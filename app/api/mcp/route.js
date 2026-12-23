import { logRequest, pathOnly } from "@/lib/reqlog";
import { NextResponse } from "next/server";
import { storeMcpDownload } from "@/lib/mcp-downloads";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 600;

// A small MCP server (Streamable HTTP, stateless, JSON replies only).
// The caller authenticates as a service. The service route enforces its host allowlist
// and adds the proxy's encrypted token. The MCP stores no credentials.
// Optional env:
//   MCP_PROXY_BASE   where to reach our own proxy (default: this container, 127.0.0.1:$PORT)

const SERVER_INFO = { name: "token-proxy-mcp", version: "3.0.0" };
const SUPPORTED_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];
const METHODS = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"];
const BODY_METHODS = ["POST", "PUT", "PATCH", "DELETE"];
const TIMEOUT_MS = 10 * 60_000;
const MAX_OUT = 60_000; // characters returned to the AI
const MAX_MCP_BINARY_BYTES = 512 * 1024;
const MAX_MCP_REQUEST_BYTES = 1024 * 1024;

function rpcResult(id, result) {
  return { jsonrpc: "2.0", id, result };
}

function rpcError(id, code, message) {
  return { jsonrpc: "2.0", id: id ?? null, error: { code, message } };
}

function textResult(text, isError = false) {
  return { content: [{ type: "text", text }], isError };
}

const TOOL = {
  name: "proxy_request",
  description: "Call an API, execute a command that can return a workspace archive, or coordinate a provider-to-provider streaming transfer. Large binary downloads and command archives are returned as short-lived single-use download links. Credentials are never returned.",
  inputSchema: {
    type: "object",
    properties: {
      mode: { type: "string", enum: ["api", "command", "transfer"], description: "Use api for HTTP requests, command for CLI execution, or transfer for an authorized provider-to-provider streaming copy." },
      source: { type: "object", description: "Source endpoint for transfer mode.", properties: { service_id: {type:"string"}, service_key:{type:"string"}, host:{type:"string"}, path:{type:"string"} }, required:["service_id","service_key","host","path"], additionalProperties:false },
      destination: { type: "object", description: "Destination endpoint for transfer mode.", properties: { service_id: {type:"string"}, service_key:{type:"string"}, host:{type:"string"}, path:{type:"string"}, method:{type:"string",enum:["POST","PUT"]} }, required:["service_id","service_key","host","path"], additionalProperties:false },
      service_id: { type: "string", description: "The service UUID for API or command mode" },
      service_key: { type: "string", description: "The service key" },
      host: { type: "string", description: "An exact hostname from the service allowed-host list" },
      method: { type: "string", enum: METHODS, description: "HTTP method" },
      path: {
        type: "string",
        description: "Path and optional query, starting with '/', e.g. /repos/owner/name/issues?state=open",
      },
      body: {
        description: "Optional JSON/text body for POST, PUT, PATCH, DELETE in API mode.",
        type: ["object", "array", "string", "number", "boolean", "null"],
      },
      body_base64: { type: "string", description: "Optional binary upload body, base64 encoded. Maximum 512 KiB per MCP call; use provider multipart/chunk APIs for larger uploads." },
      content_type: { type: "string", description: "Content-Type for body_base64 uploads; defaults to application/octet-stream." },
      content_range: { type: "string", description: "Optional Content-Range for an upstream multipart/chunk upload, e.g. bytes 0-65535/1000000." },
      range: { type: "string", description: "Optional explicit byte range for binary downloads, e.g. bytes=0-524287. Maximum 512 KiB per range; upstream must support HTTP Range." },
      binary: { type: "boolean", description: "Treat the API response as a file even when its MIME type is text or JSON; the proxy returns a short-lived single-use download link." },
      command: { type: "string", description: "Executable name for command mode, for example gh." },
      args: { type: "array", items: { type: "string" }, description: "Argument array for command mode. Do not use a shell command string." },
      return_files: { type: "boolean", description: "For command mode, return the command working directory (including .git) as a tar.gz archive. The archive is scrubbed for the proxy token and limited to 512 MiB." },
    },
    required: [],
    additionalProperties: false,
  },
};

function validPath(path) {
  if (typeof path !== "string" || !path.startsWith("/")) return false;
  if (path.startsWith("//") || path.includes("#") || path.includes("\\")) return false;
  let decoded;
  try {
    decoded = decodeURIComponent(path);
  } catch {
    return false;
  }
  if (/^\/*https?:/i.test(decoded)) return false;
  // Block "." and ".." as path steps only. Query values may contain dots:
  // every Oracle Cloud ID (ocid1.tenancy.oc1..aaaa) has "..".
  const pathPart = decoded.split("?")[0];
  if (pathPart.split("/").some((segment) => segment === "." || segment === "..")) return false;
  return true;
}

function validServiceId(id) {
  return typeof id === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
}

function validServiceKey(key) {
  return typeof key === "string" && /^px_live_[A-Za-z0-9_-]{16,200}$/.test(key);
}

function validHost(host) {
  return typeof host === "string" && host.length <= 253 && host === host.toLowerCase() && !host.endsWith(".") && host.split(".").every(p => /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(p));
}

function parseByteRange(value) {
  if (typeof value !== "string") return null;
  const match = /^bytes=(\d+)-(\d+)$/.exec(value);
  if (!match) return null;
  const start = Number(match[1]);
  const end = Number(match[2]);
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || end < start) return null;
  const size = end - start + 1;
  if (size < 1 || size > MAX_MCP_BINARY_BYTES) return null;
  return { start, end, size };
}

function decodeBinaryBody(value) {
  if (typeof value !== "string" || !value || value.length > Math.ceil(MAX_MCP_BINARY_BYTES / 3) * 4) return null;
  if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) return null;
  const bytes = Buffer.from(value, "base64");
  if (!bytes.length || bytes.length > MAX_MCP_BINARY_BYTES || bytes.toString("base64") !== value) return null;
  return bytes;
}

function validContentRange(value, byteLength) {
  if (typeof value !== "string" || value.length > 120) return false;
  const match = /^bytes (\d+)-(\d+)\/(\d+|\*)$/.exec(value);
  if (!match) return false;
  const start = Number(match[1]);
  const end = Number(match[2]);
  return Number.isSafeInteger(start) && Number.isSafeInteger(end) && end >= start && end - start + 1 === byteLength;
}

async function readBoundedRequest(req) {
  if (!req.body) return "";
  const reader = req.body.getReader();
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_MCP_REQUEST_BYTES) {
      await reader.cancel("MCP request body limit exceeded").catch(() => {});
      return null;
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks, total).toString("utf8");
}


// Always call our own proxy inside this container. We never build the target from request
// headers, so a caller cannot point this server at another address.
function ownBase() {
  const override = process.env.MCP_PROXY_BASE;
  if (override) return override.replace(/\/+$/, "");
  return `http://127.0.0.1:${process.env.PORT || 3000}`;
}

function isTextual(contentType) {
  return /^(text\/|application\/(json|xml|javascript|x-www-form-urlencoded)|.*\+(json|xml))/i.test(
    contentType || ""
  );
}

async function callProxy(args, publicBase) {
  const { service_id: serviceId, service_key: serviceKey, host } = args || {};
  const mode = args?.mode || "api";
  if (mode === "transfer") {
    if (!args.source || !args.destination) return textResult("Transfer mode requires source and destination endpoint objects.", true);
    const ac = new AbortController();
    const configured = Number(process.env.TRANSFER_TIMEOUT_MS);
    const timeout = Number.isSafeInteger(configured) && configured > 0 ? Math.min(configured, 15 * 60 * 1000) : 10 * 60 * 1000;
    const timer = setTimeout(() => ac.abort(), timeout + 5000);
    try {
      const res = await fetch(ownBase() + "/api/transfers", { method: "POST", headers: { "content-type": "application/json", "user-agent": "token-proxy-mcp" }, body: JSON.stringify({source:args.source,destination:args.destination}), redirect: "manual", signal: ac.signal });
      const result = await res.json().catch(() => null);
      if (!res.ok) return textResult("Transfer failed: HTTP " + res.status + "\n" + JSON.stringify(result || {}), true);
      return textResult("Transfer completed: " + JSON.stringify(result));
    } catch (e) {
      return textResult(e?.name === "AbortError" ? "The provider-to-provider transfer timed out." : "The provider-to-provider transfer failed.", true);
    } finally { clearTimeout(timer); }
  }
  if (!validServiceId(serviceId)) return textResult("Bad service_id.", true);
  if (!validServiceKey(serviceKey)) return textResult("Bad service_key.", true);
  if (!validHost(host)) return textResult("Bad host.", true);

  if (mode === "command") {
    if (typeof args.command !== "string" || !args.command.trim() || !Array.isArray(args.args) || args.args.length > 100 || args.args.some(arg => typeof arg !== "string")) {
      return textResult("Command mode requires a command string and an array of string args.", true);
    }
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), TIMEOUT_MS + 5_000);
    try {
      const res = await fetch(`${ownBase()}/s/${encodeURIComponent(serviceId)}/${encodeURIComponent(host)}`, {
        method: "POST",
        headers: { authorization: `Bearer ${serviceKey}`, "content-type": "application/json", "user-agent": "token-proxy-mcp" },
        body: JSON.stringify({ command: args.command, args: args.args, ...(args.return_files === true ? { return_files: true } : {}) }),
        redirect: "manual", signal: ac.signal,
      });
      if (!res.ok) {
        const detail = await res.text().catch(() => "");
        return textResult(`HTTP ${res.status}\n${detail.slice(0, MAX_OUT)}`, true);
      }
      if ((res.headers.get("content-type") || "").includes("application/gzip")) {
        try {
          const { id: downloadId, bytes } = await storeMcpDownload(res.body);
          const link = new URL("/api/mcp/download/" + downloadId, publicBase).toString();
          return textResult("Command completed. Archive: " + bytes + " bytes. Download link (expires in 10 minutes and works once): " + link);
        } catch (error) {
          await res.body?.cancel().catch(() => {});
          return textResult(error instanceof RangeError ? error.message : "Could not stage the command archive for download.", true);
        }
      }
      const result = await res.json().catch(() => null);
      return textResult(JSON.stringify(result));
    } catch (e) {
      return textResult(e?.name === "AbortError" ? "The command request took too long." : "The command request failed.", true);
    } finally { clearTimeout(timer); }
  }
  if (mode !== "api") return textResult("Unsupported mode. Use 'api', 'command' or 'transfer'.", true);
  const { path } = args || {};
  const method = String(args?.method || "").toUpperCase();
  if (!METHODS.includes(method)) return textResult(`Unsupported method: ${method || "(none)"}`, true);
  if (!validPath(path)) return textResult("Bad path. It must start with '/' and stay on the proxy's host.", true);
  const url = `${ownBase()}/api/forward/${encodeURIComponent(serviceId)}/${encodeURIComponent(host)}${path}`;
  const headers = { authorization: "Bearer " + serviceKey, accept: "application/json, text/plain;q=0.9, */*;q=0.5", "user-agent": "token-proxy-mcp" };
  const apiPath = path.split("?")[0];
  const githubBinaryRequest = host === "api.github.com" && (args.binary === true || args.range !== undefined);
  if (githubBinaryRequest && /^\/repos\/[^/]+\/[^/]+\/releases\/assets\/\d+$/.test(apiPath)) {
    headers.accept = "application/octet-stream";
  } else if (githubBinaryRequest && /^\/repos\/[^/]+\/[^/]+\/contents\/.+$/.test(apiPath)) {
    headers.accept = "application/vnd.github.raw+json";
  }
  let body;
  if (args.body_base64 !== undefined) {
    if (!BODY_METHODS.includes(method) || (args.body !== undefined && args.body !== null)) {
      return textResult("body_base64 is only valid for a body method and cannot be combined with body.", true);
    }
    const binaryUpload = decodeBinaryBody(args.body_base64);
    if (!binaryUpload) return textResult("Invalid binary body. Provide valid base64 data no larger than 512 KiB.", true);
    const contentType = args.content_type || "application/octet-stream";
    if (typeof contentType !== "string" || contentType.length > 200 || /[\r\n]/.test(contentType)) {
      return textResult("Invalid content_type.", true);
    }
    if (args.content_range !== undefined && !validContentRange(args.content_range, binaryUpload.byteLength)) {
      return textResult("Invalid content_range or its byte count does not match body_base64.", true);
    }
    headers["content-type"] = contentType;
    headers["x-token-proxy-transfer"] = "stream";
    if (args.content_range) headers["content-range"] = args.content_range;
    body = binaryUpload;
  } else if (args.content_range !== undefined) {
    return textResult("content_range requires body_base64.", true);
  } else if (BODY_METHODS.includes(method) && args.body !== undefined && args.body !== null) {
    if (typeof args.body === "string") body = args.body;
    else { body = JSON.stringify(args.body); headers["content-type"] = "application/json"; }
  }

  if (args.binary !== undefined && typeof args.binary !== "boolean") return textResult("binary must be true or false.", true);
  let requestedRange = null;
  if (args.range !== undefined) {
    requestedRange = parseByteRange(args.range);
    if (!requestedRange) return textResult("Invalid range. Use an explicit byte range no larger than 512 KiB, e.g. bytes=0-524287.", true);
    headers.range = args.range;
    headers["x-token-proxy-transfer"] = "stream";
  }
  if (args.binary === true) headers["x-token-proxy-transfer"] = "stream";

  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { method, headers, body, redirect: "manual", signal: ac.signal });
    const contentType = res.headers.get("content-type") || "";
    const isError = res.status >= 400;
    if (method === "HEAD") return textResult("HTTP " + res.status, isError);
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      return textResult("HTTP " + res.status + "\nUpstream redirect URL: " + res.headers.get("location") + "\nOnly follow a provider redirect when its hostname is expected for this provider.", isError);
    }
    if (args.binary === true || requestedRange !== null || !isTextual(contentType)) {
      if (requestedRange && res.status !== 206) {
        await res.body?.cancel().catch(() => {});
        return textResult("HTTP " + res.status + "\\nThe upstream did not honor the Range request. Chunked MCP downloads require upstream HTTP Range support.", true);
      }
      if (!res.ok) {
        const detail = await res.text().catch(() => "");
        return textResult("HTTP " + res.status + "\\n" + detail.slice(0, MAX_OUT), true);
      }
      try {
        const { id: downloadId, bytes } = await storeMcpDownload(res.body);
        const link = new URL("/api/mcp/download/" + downloadId, publicBase).toString();
        const contentRange = res.headers.get("content-range");
        return textResult("HTTP " + res.status + "\\nFile ready: " + bytes + " bytes; " + (contentType || "application/octet-stream") + (contentRange ? "; " + contentRange : "") + ". Download link (expires in 10 minutes and works once): " + link);
      } catch (error) {
        await res.body?.cancel().catch(() => {});
        return textResult(error instanceof RangeError ? error.message : "Could not stage the file for download.", true);
      }
    }
    let text = await res.text();
    text = text.split(serviceKey).join("[REDACTED]");
    let note = "";
    if (text.length > MAX_OUT) { text = text.slice(0, MAX_OUT); note = " (output truncated)"; }
    return textResult("HTTP " + res.status + note + "\n" + text, isError);
  } catch (e) {
    return textResult(e?.name === "AbortError" ? "The proxy took too long to answer." : "The proxy request failed.", true);
  } finally { clearTimeout(timer); }
}
async function handleMessage(msg, publicBase) {
  if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") {
    return rpcError(msg?.id, -32600, "Invalid request");
  }
  const { id, method, params } = msg;
  const isNotification = id === undefined;

  switch (method) {
    case "initialize": {
      const asked = params?.protocolVersion;
      const protocolVersion = SUPPORTED_VERSIONS.includes(asked) ? asked : SUPPORTED_VERSIONS[0];
      return rpcResult(id, { protocolVersion, capabilities: { tools: {} }, serverInfo: SERVER_INFO });
    }
    case "ping":
      return isNotification ? null : rpcResult(id, {});
    case "tools/list":
      return rpcResult(id, { tools: [TOOL] });
    case "tools/call":
      if (params?.name !== "proxy_request") {
        return rpcError(id, -32602, `Unknown tool: ${params?.name}`);
      }
      return rpcResult(id, await callProxy(params.arguments || {}, publicBase));
    default:
      if (isNotification || method.startsWith("notifications/")) return null;
      return rpcError(id, -32601, `Method not found: ${method}`);
  }
}

async function post(req, info) {
  let payload;
  const contentLength = Number(req.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > MAX_MCP_REQUEST_BYTES) {
    return NextResponse.json(rpcError(null, -32600, "MCP request body exceeds 1 MiB."), { status: 413 });
  }
  try {
    const raw = await readBoundedRequest(req);
    if (raw === null) return NextResponse.json(rpcError(null, -32600, "MCP request body exceeds 1 MiB."), { status: 413 });
    payload = JSON.parse(raw);
    info.payload = payload;
  } catch {
    return NextResponse.json(rpcError(null, -32700, "Parse error"), { status: 400 });
  }

  try {
    const publicBase = new URL(req.url).origin;
    if (Array.isArray(payload)) {
      const out = (await Promise.all(payload.map((message) => handleMessage(message, publicBase)))).filter(Boolean);
      return out.length ? NextResponse.json(out) : new Response(null, { status: 202 });
    }
    const out = await handleMessage(payload, publicBase);
    return out ? NextResponse.json(out) : new Response(null, { status: 202 });
  } catch (e) {
    console.error("mcp error:", e?.message || e);
    return NextResponse.json(rpcError(payload?.id, -32603, "Internal error"), { status: 500 });
  }
}

function describeCall(payload) {
  const m = Array.isArray(payload) ? payload[0] : payload;
  const a = m?.params?.arguments || {};
  // Routing fields only. Nothing secret and no request content is ever logged.
  return {
    rpc: m?.method, mode: a.mode, serviceId: a.service_id, host: a.host,
    method: a.method, path: typeof a.path === "string" ? pathOnly(a.path) : undefined,
    command: a.command,
  };
}
export async function POST(req) {
  const started = Date.now();
  const info = {};
  const res = await post(req, info);
  logRequest({ route: "mcp", ...describeCall(info.payload), status: res.status, ms: Date.now() - started });
  return res;
}

// No server-initiated streams: clients use POST only.
export async function GET() {
  return new Response(null, { status: 405, headers: { allow: "POST" } });
}

export async function DELETE() {
  return new Response(null, { status: 405, headers: { allow: "POST" } });
}

import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// A small MCP server (Streamable HTTP, stateless, JSON replies only).
// The caller authenticates as a service. The service route enforces its host allowlist
// and adds the proxy's encrypted token. The MCP stores no credentials.
// Optional env:
//   MCP_PROXY_BASE   where to reach our own proxy (default: this container, 127.0.0.1:$PORT)

const SERVER_INFO = { name: "token-proxy-mcp", version: "3.0.0" };
const SUPPORTED_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];
const METHODS = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"];
const BODY_METHODS = ["POST", "PUT", "PATCH", "DELETE"];
const TIMEOUT_MS = 30_000;
const MAX_OUT = 60_000; // characters returned to the AI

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
  description: "Call an API or execute a command through a service. Use mode api with method/path, or mode command with command/args. Supply service_id, service_key and an exact allowed host. The real token is added server-side. Never repeat the service_key.",
  inputSchema: {
    type: "object",
    properties: {
      mode: { type: "string", enum: ["api", "command"], description: "Use api for HTTP requests (default), or command to execute a CLI command inside the service container." },
      service_id: { type: "string", description: "The service UUID" },
      service_key: { type: "string", description: "The service key" },
      host: { type: "string", description: "An exact hostname from the service allowed-host list" },
      method: { type: "string", enum: METHODS, description: "HTTP method" },
      path: {
        type: "string",
        description: "Path and optional query, starting with '/', e.g. /repos/owner/name/issues?state=open",
      },
      body: {
        description: "Optional body for POST, PUT, PATCH, DELETE in API mode. An object or array is sent as JSON.",
        type: ["object", "array", "string", "number", "boolean", "null"],
      },
      command: { type: "string", description: "Executable name for command mode, for example gh." },
      args: { type: "array", items: { type: "string" }, description: "Argument array for command mode. Do not use a shell command string." },
    },
    required: ["service_id", "service_key", "host"],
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
  if (decoded.includes("..") || /^\/*https?:/i.test(decoded)) return false;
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

async function callProxy(args) {
  const { service_id: serviceId, service_key: serviceKey, host } = args || {};
  const mode = args?.mode || "api";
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
        body: JSON.stringify({ command: args.command, args: args.args }),
        redirect: "manual", signal: ac.signal,
      });
      const result = await res.json().catch(() => null);
      if (!res.ok) return textResult(`HTTP ${res.status}\n${JSON.stringify(result || {})}`, true);
      return textResult(JSON.stringify(result));
    } catch (e) {
      return textResult(e?.name === "AbortError" ? "The command request took too long." : "The command request failed.", true);
    } finally { clearTimeout(timer); }
  }
  if (mode !== "api") return textResult("Unsupported mode. Use 'api' or 'command'.", true);
  const { path } = args || {};
  const method = String(args?.method || "").toUpperCase();
  if (!METHODS.includes(method)) return textResult(`Unsupported method: ${method || "(none)"}`, true);
  if (!validPath(path)) return textResult("Bad path. It must start with '/' and stay on the proxy's host.", true);
  const url = `${ownBase()}/api/forward/${encodeURIComponent(serviceId)}/${encodeURIComponent(host)}${path}`;
  const headers = { authorization: `Bearer ${serviceKey}`, accept: "application/json, text/plain;q=0.9, */*;q=0.5", "user-agent": "token-proxy-mcp" };
  let body;
  if (BODY_METHODS.includes(method) && args.body !== undefined && args.body !== null) {
    if (typeof args.body === "string") body = args.body;
    else { body = JSON.stringify(args.body); headers["content-type"] = "application/json"; }
  }
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { method, headers, body, redirect: "manual", signal: ac.signal });
    const contentType = res.headers.get("content-type") || "";
    const isError = res.status >= 400;
    if (method === "HEAD") return textResult(`HTTP ${res.status}`, isError);
    if (!isTextual(contentType)) {
      const size = (await res.arrayBuffer()).byteLength;
      return textResult(`HTTP ${res.status}\n[Binary response: ${contentType || "unknown type"}, ${size} bytes. Not returned through the MCP.]`, isError);
    }
    let text = await res.text();
    text = text.split(serviceKey).join("[REDACTED]");
    let note = "";
    if (text.length > MAX_OUT) { text = text.slice(0, MAX_OUT); note = " (output truncated)"; }
    return textResult(`HTTP ${res.status}${note}\n${text}`, isError);
  } catch (e) {
    return textResult(e?.name === "AbortError" ? "The proxy took too long to answer." : "The proxy request failed.", true);
  } finally { clearTimeout(timer); }
}
async function handleMessage(msg) {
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
      return rpcResult(id, await callProxy(params.arguments || {}));
    default:
      if (isNotification || method.startsWith("notifications/")) return null;
      return rpcError(id, -32601, `Method not found: ${method}`);
  }
}

export async function POST(req) {
  let payload;
  try {
    payload = await req.json();
  } catch {
    return NextResponse.json(rpcError(null, -32700, "Parse error"), { status: 400 });
  }

  try {
    if (Array.isArray(payload)) {
      const out = (await Promise.all(payload.map(handleMessage))).filter(Boolean);
      return out.length ? NextResponse.json(out) : new Response(null, { status: 202 });
    }
    const out = await handleMessage(payload);
    return out ? NextResponse.json(out) : new Response(null, { status: 202 });
  } catch (e) {
    console.error("mcp error:", e?.message || e);
    return NextResponse.json(rpcError(payload?.id, -32603, "Internal error"), { status: 500 });
  }
}

// No server-initiated streams: clients use POST only.
export async function GET() {
  return new Response(null, { status: 405, headers: { allow: "POST" } });
}

export async function DELETE() {
  return new Response(null, { status: 405, headers: { allow: "POST" } });
}

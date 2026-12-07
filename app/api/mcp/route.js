import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// A small MCP server (Streamable HTTP, stateless, JSON replies only).
//
// One tool, `proxy_request`, calls ANY proxy made on this site. The caller sends the
// proxy id and proxy key (both are in the SKILL.md the user downloaded) with each call.
// The MCP does not know GitHub, Inworld or any other service: it only calls our own
// proxy at /p/<proxy_id>/..., and the proxy adds the real token and forwards the request.
//
// The proxy key is the only lock. The proxy still checks it, applies the on/off switch,
// the rate limit and the request log. The MCP stores nothing.
//
// Optional env:
//   MCP_PROXY_BASE   where to reach our own proxy (default: this container, 127.0.0.1:$PORT)

const SERVER_INFO = { name: "token-proxy-mcp", version: "2.0.0" };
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
  description:
    "Call an API through one of the user's token proxies. The real token is added on the " +
    "server and is never visible. Give the proxy_id and proxy_key from the proxy's SKILL.md, " +
    "then an HTTP method and a path that starts with '/', for example GET /user/repos. " +
    "Never repeat the proxy_key in your replies to the user.",
  inputSchema: {
    type: "object",
    properties: {
      proxy_id: { type: "string", description: "The proxy id (the part after /p/ in the proxy address)" },
      proxy_key: { type: "string", description: "The proxy key, starts with px_live_" },
      method: { type: "string", enum: METHODS, description: "HTTP method" },
      path: {
        type: "string",
        description: "Path and optional query, starting with '/', e.g. /repos/owner/name/issues?state=open",
      },
      body: {
        description: "Optional body for POST, PUT, PATCH, DELETE. An object or array is sent as JSON.",
        type: ["object", "array", "string", "number", "boolean", "null"],
      },
    },
    required: ["proxy_id", "proxy_key", "method", "path"],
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

function validProxyId(id) {
  return typeof id === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(id);
}

function validProxyKey(key) {
  return typeof key === "string" && /^px_live_[A-Za-z0-9_-]{16,200}$/.test(key);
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
  const { proxy_id: proxyId, proxy_key: proxyKey, path } = args || {};
  const method = String(args?.method || "").toUpperCase();

  if (!validProxyId(proxyId)) return textResult("Bad proxy_id.", true);
  if (!validProxyKey(proxyKey)) return textResult("Bad proxy_key. It should start with px_live_.", true);
  if (!METHODS.includes(method)) return textResult(`Unsupported method: ${method || "(none)"}`, true);
  if (!validPath(path)) {
    return textResult("Bad path. It must start with '/' and stay on the proxy's host.", true);
  }

  const url = `${ownBase()}/p/${encodeURIComponent(proxyId)}${path}`;
  const headers = {
    authorization: `Bearer ${proxyKey}`,
    accept: "application/json, text/plain;q=0.9, */*;q=0.5",
    "user-agent": "token-proxy-mcp",
  };

  let body;
  if (BODY_METHODS.includes(method) && args.body !== undefined && args.body !== null) {
    if (typeof args.body === "string") {
      body = args.body;
    } else {
      body = JSON.stringify(args.body);
      headers["content-type"] = "application/json";
    }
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
      return textResult(
        `HTTP ${res.status}\n[Binary response: ${contentType || "unknown type"}, ${size} bytes. ` +
          `Not returned through the MCP.]`,
        isError
      );
    }

    let text = await res.text();
    text = text.split(proxyKey).join("[REDACTED]"); // never hand the key back
    let note = "";
    if (text.length > MAX_OUT) {
      text = text.slice(0, MAX_OUT);
      note = " (output truncated)";
    }
    return textResult(`HTTP ${res.status}${note}\n${text}`, isError);
  } catch (e) {
    return textResult(
      e?.name === "AbortError" ? "The proxy took too long to answer." : "The proxy request failed.",
      true
    );
  } finally {
    clearTimeout(timer);
  }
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

import crypto from "node:crypto";
import { publicOrigin } from "@/lib/origin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// A small MCP server (Streamable HTTP, stateless, JSON replies only).
// It gives an AI one tool, `proxy_request`, that calls ONE proxy of yours.
// The proxy key lives in env vars here; the AI never sees it.
//
// Env:
//   MCP_SECRET       secret the caller must present (Bearer header or ?key=)
//   MCP_PROXY_ID     id of the proxy to call (the <proxy_id> in /p/<proxy_id>/...)
//   MCP_PROXY_KEY    that proxy's px_live_... key
//   MCP_PROXY_BASE   optional; defaults to this deployment's own origin
//   MCP_ALLOW_WRITE  optional; "true" to allow POST/PUT/PATCH/DELETE (default: read-only)

const SERVER_INFO = { name: "token-proxy-mcp", version: "1.0.0" };
const SUPPORTED_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];
const TIMEOUT_MS = 30_000;
const MAX_OUT = 60_000; // characters returned to the AI
const READ_METHODS = ["GET", "HEAD"];
const WRITE_METHODS = ["POST", "PUT", "PATCH", "DELETE"];

function sha(s) {
  return crypto.createHash("sha256").update(String(s)).digest();
}

function authorized(req) {
  const secret = process.env.MCP_SECRET;
  if (!secret) return false;
  const header = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  const query = new URL(req.url).searchParams.get("key") || "";
  const given = header || query;
  if (!given) return false;
  return crypto.timingSafeEqual(sha(given), sha(secret));
}

function rpcResult(id, result) {
  return { jsonrpc: "2.0", id, result };
}

function rpcError(id, code, message) {
  return { jsonrpc: "2.0", id: id ?? null, error: { code, message } };
}

function allowWrite() {
  return process.env.MCP_ALLOW_WRITE === "true";
}

function toolDefinition() {
  const methods = allowWrite() ? [...READ_METHODS, ...WRITE_METHODS] : READ_METHODS;
  return {
    name: "proxy_request",
    description:
      "Call the configured API through the token proxy. The real token is attached on the server. " +
      "Give a method and a path that starts with '/', e.g. GET /user/repos. " +
      (allowWrite()
        ? "Write methods are enabled."
        : "This server is read-only: only GET and HEAD work."),
    inputSchema: {
      type: "object",
      properties: {
        method: { type: "string", enum: methods, description: "HTTP method" },
        path: {
          type: "string",
          description: "Path (and optional query) starting with '/', e.g. /repos/owner/name/issues?state=open",
        },
        body: {
          description: "Optional JSON body for write methods",
          type: ["object", "array", "string", "number", "boolean", "null"],
        },
      },
      required: ["method", "path"],
      additionalProperties: false,
    },
  };
}

function textResult(text, isError = false) {
  return { content: [{ type: "text", text }], isError };
}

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

async function callProxy(args, req) {
  const proxyId = process.env.MCP_PROXY_ID;
  const proxyKey = process.env.MCP_PROXY_KEY;
  if (!proxyId || !proxyKey) {
    return textResult("This MCP server is not configured (missing proxy id or key).", true);
  }

  const method = String(args?.method || "").toUpperCase();
  const path = args?.path;

  const allowed = allowWrite() ? [...READ_METHODS, ...WRITE_METHODS] : READ_METHODS;
  if (!allowed.includes(method)) {
    return textResult(
      WRITE_METHODS.includes(method)
        ? `${method} is blocked: this server is read-only.`
        : `Unsupported method: ${method}`,
      true
    );
  }
  if (!validPath(path)) {
    return textResult("Bad path. It must start with '/' and stay on the configured host.", true);
  }

  const base = (process.env.MCP_PROXY_BASE || publicOrigin(req)).replace(/\/+$/, "");
  const url = `${base}/p/${encodeURIComponent(proxyId)}${path}`;

  const headers = {
    authorization: `Bearer ${proxyKey}`,
    accept: "application/json",
    "user-agent": "token-proxy-mcp",
  };
  let body;
  if (WRITE_METHODS.includes(method) && args.body !== undefined && args.body !== null) {
    body = typeof args.body === "string" ? args.body : JSON.stringify(args.body);
    if (typeof args.body !== "string") headers["content-type"] = "application/json";
  }

  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { method, headers, body, redirect: "manual", signal: ac.signal });
    let text = method === "HEAD" ? "" : await res.text();
    // belt and braces: never hand the proxy key back to the AI
    text = text.split(proxyKey).join("[REDACTED]");
    let truncated = false;
    if (text.length > MAX_OUT) {
      text = text.slice(0, MAX_OUT);
      truncated = true;
    }
    const head = `HTTP ${res.status}${truncated ? " (output truncated)" : ""}`;
    return textResult(`${head}\n${text}`, res.status >= 400);
  } catch (e) {
    return textResult(
      e?.name === "AbortError" ? "The proxy took too long to answer." : "The proxy request failed.",
      true
    );
  } finally {
    clearTimeout(timer);
  }
}

async function handleMessage(msg, req) {
  if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") {
    return rpcError(msg?.id, -32600, "Invalid request");
  }
  const { id, method, params } = msg;
  const isNotification = id === undefined;

  switch (method) {
    case "initialize": {
      const asked = params?.protocolVersion;
      const protocolVersion = SUPPORTED_VERSIONS.includes(asked) ? asked : SUPPORTED_VERSIONS[0];
      return rpcResult(id, {
        protocolVersion,
        capabilities: { tools: {} },
        serverInfo: SERVER_INFO,
      });
    }
    case "ping":
      return isNotification ? null : rpcResult(id, {});
    case "tools/list":
      return rpcResult(id, { tools: [toolDefinition()] });
    case "tools/call": {
      if (params?.name !== "proxy_request") {
        return rpcError(id, -32602, `Unknown tool: ${params?.name}`);
      }
      return rpcResult(id, await callProxy(params.arguments || {}, req));
    }
    default:
      if (isNotification || method.startsWith("notifications/")) return null;
      return rpcError(id, -32601, `Method not found: ${method}`);
  }
}

export async function POST(req) {
  if (!process.env.MCP_SECRET) {
    return Response.json({ error: "MCP is not enabled" }, { status: 503 });
  }
  if (!authorized(req)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  let payload;
  try {
    payload = await req.json();
  } catch {
    return Response.json(rpcError(null, -32700, "Parse error"), { status: 400 });
  }

  try {
    if (Array.isArray(payload)) {
      const out = (await Promise.all(payload.map((m) => handleMessage(m, req)))).filter(Boolean);
      return out.length ? Response.json(out) : new Response(null, { status: 202 });
    }
    const out = await handleMessage(payload, req);
    return out ? Response.json(out) : new Response(null, { status: 202 });
  } catch (e) {
    console.error("mcp error:", e?.message || e);
    return Response.json(rpcError(payload?.id, -32603, "Internal error"), { status: 500 });
  }
}

// No server-initiated streams: tell clients to use POST only.
export async function GET() {
  return new Response(null, { status: 405, headers: { allow: "POST" } });
}

export async function DELETE() {
  return new Response(null, { status: 405, headers: { allow: "POST" } });
}

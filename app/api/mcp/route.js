import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SERVER_INFO = { name: "token-proxy-mcp", version: "3.0.0" };
const SUPPORTED_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];
const TIMEOUT_MS = 35_000;
const MAX_OUT = 60_000;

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
    "Run a GitHub CLI command through the selected token proxy. Put the gh arguments in body as an array of strings, for example [\"repo\", \"list\", \"--limit\", \"5\"]. " +
    "The server runs gh and supplies the stored GitHub token. The real token is never returned. " +
    "Do not use shell syntax; each array item is one command-line argument.",
  inputSchema: {
    type: "object",
    properties: {
      proxy_id: {
        type: "string",
        description: "The id of the GitHub proxy selected for this service",
      },
      proxy_key: {
        type: "string",
        description: "The proxy key from the proxy's SKILL.md",
      },
      body: {
        type: "array",
        description: "GitHub CLI arguments. Each item is one literal argument passed to gh.",
        minItems: 1,
        maxItems: 100,
        items: { type: "string", minLength: 1, maxLength: 4096 },
      },
    },
    required: ["proxy_id", "proxy_key", "body"],
    additionalProperties: false,
  },
};

function validProxyId(id) {
  return typeof id === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(id);
}

function validProxyKey(key) {
  return typeof key === "string" && /^px_live_[A-Za-z0-9_-]{16,200}$/.test(key);
}

function validArguments(args) {
  return (
    Array.isArray(args) &&
    args.length >= 1 &&
    args.length <= 100 &&
    args.every((arg) => typeof arg === "string" && arg.length >= 1 && arg.length <= 4096 && !arg.includes("\\0"))
  );
}

function ownBase() {
  const override = process.env.MCP_PROXY_BASE;
  if (override) return override.replace(/\\/+$/, "");
  return `http://127.0.0.1:${process.env.PORT || 3000}`;
}

async function callProxy(args) {
  const { proxy_id: proxyId, proxy_key: proxyKey, body } = args || {};
  if (!validProxyId(proxyId)) return textResult("Bad proxy_id.", true);
  if (!validProxyKey(proxyKey)) return textResult("Bad proxy_key.", true);
  if (!validArguments(body)) return textResult("Bad body. Supply 1–100 non-empty GitHub CLI argument strings.", true);

  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${ownBase()}/p/${encodeURIComponent(proxyId)}`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${proxyKey}`,
        "content-type": "application/json",
        accept: "application/json",
        "user-agent": "token-proxy-mcp",
      },
      body: JSON.stringify(body),
      redirect: "manual",
      signal: ac.signal,
    });
    const payload = await res.json().catch(() => null);
    if (!res.ok) {
      const message = typeof payload?.error === "string" ? payload.error : `Proxy request failed (HTTP ${res.status}).`;
      return textResult(message.split(proxyKey).join("[REDACTED]"), true);
    }
    if (!payload || !Number.isInteger(payload.exit_code)) {
      return textResult("The command runner returned an invalid response.", true);
    }
    let output = [
      `Exit code: ${payload.exit_code}`,
      payload.stdout ? `STDOUT:\\n${payload.stdout}` : "",
      payload.stderr ? `STDERR:\\n${payload.stderr}` : "",
    ].filter(Boolean).join("\\n\\n");
    output = output.split(proxyKey).join("[REDACTED]");
    if (output.length > MAX_OUT) output = output.slice(0, MAX_OUT) + "\\n[Output truncated]";
    return textResult(output || "Command completed with no output.", payload.exit_code !== 0);
  } catch (e) {
    return textResult(
      e?.name === "AbortError" ? "The command runner took too long to answer." : "The command request failed.",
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

export async function GET() {
  return new Response(null, { status: 405, headers: { allow: "POST" } });
}

export async function DELETE() {
  return new Response(null, { status: 405, headers: { allow: "POST" } });
}

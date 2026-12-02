// Vault function: attaches the real token server-side and forwards the request.
// The agent never sees the token. See /tokens.json for the allowlist.
import tokensConfig from "../tokens.json" with { type: "json" };

const CONFIG = tokensConfig.tokens;
const AGENT_KEYS = Object.entries(process.env)
  .filter(([k]) => k.startsWith("AGENT_KEY_"))
  .map(([, v]) => v);

function stripSecrets(obj) {
  const s = JSON.stringify(obj);
  // Remove anything that looks like a token before returning.
  return s.replace(/gh[pousr]_[A-Za-z0-9]+/g, "[REDACTED]");
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.statusCode = 405;
    return res.end("Method Not Allowed");
  }

  // 1. Agent key check.
  const auth = req.headers["authorization"] || "";
  const key = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!key || !AGENT_KEYS.includes(key)) {
    res.statusCode = 401;
    return res.end("Unauthorized");
  }

  let body;
  try {
    body = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
  } catch {
    res.statusCode = 400;
    return res.end("Bad JSON");
  }

  const { token: name, method, path } = body || {};
  const cfg = CONFIG.find((t) => t.name === name);
  if (!cfg) {
    res.statusCode = 400;
    return res.end("Unknown token");
  }

  const m = String(method || "GET").toUpperCase();
  if (!cfg.allowedMethods.includes(m)) {
    res.statusCode = 403;
    return res.end("Method not allowed for this token");
  }

  // 2. Path allowlist (prefix match, no traversal).
  const p = String(path || "");
  if (!p.startsWith("/") || p.includes("..")) {
    res.statusCode = 400;
    return res.end("Bad path");
  }
  const okPath = cfg.allowedPaths.some((pre) => p === pre || p.startsWith(pre + "/") || p.startsWith(pre + "?"));
  if (!okPath) {
    res.statusCode = 403;
    return res.end("Path not allowed for this token");
  }

  // 3. Resolve the real secret server-side.
  const secret = process.env["TOKEN_" + name.toUpperCase()];
  if (!secret) {
    res.statusCode = 500;
    return res.end("Token not configured");
  }

  // 4. Forward. redirect: "error" blocks cross-host redirects.
  const url = `https://${cfg.host}${p}`;
  let upstream;
  try {
    upstream = await fetch(url, {
      method: m,
      redirect: "error",
      headers: {
        authorization: `Bearer ${secret}`,
        accept: "application/vnd.github+json",
        "user-agent": "vault",
        "content-type": "application/json",
      },
      body: m === "GET" || m === "DELETE" ? undefined : JSON.stringify(body.data ?? {}),
    });
  } catch (e) {
    res.statusCode = 502;
    return res.end("Upstream error: " + String(e.message || e).replace(/gh[pousr]_[A-Za-z0-9]+/g, "[REDACTED]"));
  }

  const text = await upstream.text();
  res.statusCode = upstream.status;
  res.setHeader("content-type", upstream.headers.get("content-type") || "application/json");
  // Never echo secrets back.
  res.end(stripSecrets(text));
}
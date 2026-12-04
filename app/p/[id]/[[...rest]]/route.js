import { sql } from "@/lib/db";
import { openToken } from "@/lib/crypto";
import { hashProxyKey, safeEqualHex } from "@/lib/proxykey";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY = 10 * 1024 * 1024; // 10 MB
const TIMEOUT_MS = 30_000;
const RATE_LIMIT = 120; // requests per minute per proxy

function err(status, message, extra = {}) {
  return Response.json({ error: message }, { status, headers: extra });
}

async function log(proxyId, method, path, status) {
  try {
    await sql`
      INSERT INTO request_logs (proxy_id, method, path, status)
      VALUES (${proxyId}, ${method}, ${path}, ${status})
    `;
  } catch {
    // logging must never break the proxy
  }
}

async function run(req, ctx) {
  const { id, rest } = await ctx.params;

  // 1. find proxy
  const [proxy] = await sql`
    SELECT id, host, is_active FROM proxies WHERE id = ${id}
  `;
  if (!proxy) return err(404, "Proxy not found");

  // 2. proxy key
  const auth = req.headers.get("authorization") || "";
  const key = auth.replace(/^Bearer\s+/i, "").trim();
  if (!key) return err(401, "Missing proxy key");

  const provided = Buffer.from(hashProxyKey(key)).toString("hex");
  const activeKeys = await sql`
    SELECT encode(key_hash, 'hex') AS kh
    FROM proxy_keys
    WHERE proxy_id = ${id} AND revoked_at IS NULL
  `;
  let valid = false;
  for (const row of activeKeys) {
    if (safeEqualHex(provided, row.kh)) {
      valid = true;
      break;
    }
  }
  if (!valid) return err(401, "Invalid or revoked proxy key");

  // 3. switched off
  if (!proxy.is_active) {
    return err(403, "This proxy is switched off by its owner.");
  }

  // 4. rate limit
  const [{ count }] = await sql`
    SELECT count(*)::int AS count FROM request_logs
    WHERE proxy_id = ${id} AND created_at > now() - interval '1 minute'
  `;
  if (count >= RATE_LIMIT) {
    return err(429, "Rate limit exceeded", { "retry-after": "60" });
  }

  // 5. build the path — the host is always the stored one
  const parts = Array.isArray(rest) ? rest : [];
  for (const p of parts) {
    if (p.includes("..")) return err(400, "Bad path");
  }
  if (parts.length && (/^https?:/i.test(parts[0]) || parts[0].startsWith("//"))) {
    return err(400, "Bad path");
  }
  const path = "/" + parts.join("/");
  const search = new URL(req.url).search || "";

  // 6. body (bounded)
  const method = req.method.toUpperCase();
  const hasBody = !["GET", "HEAD"].includes(method);
  let bodyBuf;
  if (hasBody) {
    bodyBuf = Buffer.from(await req.arrayBuffer());
    if (bodyBuf.length > MAX_BODY) return err(413, "Request too large");
  }

  // 7. decrypt the real token, in memory only
  const [secret] = await sql`
    SELECT
      encode(ciphertext, 'hex')    AS ciphertext,
      encode(nonce, 'hex')         AS nonce,
      encode(auth_tag, 'hex')      AS auth_tag,
      encode(encrypted_dek, 'hex') AS encrypted_dek,
      key_version
    FROM secrets WHERE proxy_id = ${id}
  `;
  if (!secret) return err(500, "Token not configured");

  let realToken;
  try {
    realToken = openToken(
      {
        ciphertext: Buffer.from(secret.ciphertext, "hex"),
        nonce: Buffer.from(secret.nonce, "hex"),
        authTag: Buffer.from(secret.auth_tag, "hex"),
        encryptedDek: Buffer.from(secret.encrypted_dek, "hex"),
        keyVersion: secret.key_version,
      },
      id
    );
  } catch {
    return err(500, "Could not decrypt token");
  }

  // 8. forward — replace Authorization, drop hop-by-hop headers
  const headers = new Headers();
  const drop = new Set([
    "host",
    "authorization",
    "connection",
    "content-length",
    "accept-encoding",
    "x-forwarded-host",
    "x-forwarded-proto",
    "x-forwarded-for",
  ]);
  for (const [k, v] of req.headers) {
    if (!drop.has(k.toLowerCase())) headers.set(k, v);
  }
  headers.set("authorization", `Bearer ${realToken}`);

  const target = `https://${proxy.host}${path}${search}`;

  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), TIMEOUT_MS);
  let upstream;
  try {
    upstream = await fetch(target, {
      method,
      headers,
      body: hasBody ? bodyBuf : undefined,
      redirect: "manual",
      signal: ac.signal,
    });
  } catch {
    clearTimeout(timer);
    await log(id, method, path, 502);
    return err(502, "Upstream request failed");
  }
  clearTimeout(timer);

  // 9. read, scrub any echoed token, return as-is
  const ab = await upstream.arrayBuffer();
  const contentType = upstream.headers.get("content-type") || "application/octet-stream";
  let out;
  if (/text|json|javascript|xml/i.test(contentType)) {
    out = Buffer.from(ab).toString("utf8").split(realToken).join("[REDACTED]");
  } else {
    out = ab;
  }

  const responseHeaders = { "content-type": contentType };
  const location = upstream.headers.get("location");
  if (location) responseHeaders["location"] = location.split(realToken).join("[REDACTED]");

  // 10. log and drop the token
  await log(id, method, path, upstream.status);
  try {
    await sql`
      UPDATE proxy_keys SET last_used_at = now()
      WHERE proxy_id = ${id} AND revoked_at IS NULL
    `;
  } catch {}

  return new Response(method === "HEAD" ? null : out, {
    status: upstream.status,
    headers: responseHeaders,
  });
}

async function handle(req, ctx) {
  try {
    return await run(req, ctx);
  } catch (e) {
    console.error("proxy error:", e?.message || e);
    return err(503, "Service temporarily unavailable", { "retry-after": "10" });
  }
}

export {
  handle as GET,
  handle as POST,
  handle as PUT,
  handle as PATCH,
  handle as DELETE,
  handle as HEAD,
  handle as OPTIONS,
};

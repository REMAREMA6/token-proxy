import { sql } from "@/lib/db";
import { openToken } from "@/lib/crypto";
import { hashProxyKey, safeEqualHex } from "@/lib/proxykey";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const MAX_BODY = 10 * 1024 * 1024;
const TIMEOUT_MS = 30_000;
const RATE_LIMIT = 120;
const MAX_RESPONSE = 10 * 1024 * 1024;

function err(status, message, headers = {}) {
  return Response.json({ error: message }, { status, headers });
}
function validId(id) {
  return typeof id === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
}
function validHost(host) {
  return typeof host === "string" && host.length <= 253 && host === host.toLowerCase() &&
    !host.endsWith(".") && host.split(".").every(p =>
      p.length > 0 && p.length <= 63 && /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(p));
}
async function readLimited(stream, limit) {
  if (!stream) return Buffer.alloc(0);
  const reader = stream.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) {
        await reader.cancel();
        return null;
      }
      chunks.push(Buffer.from(value));
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, total);
}
async function log(proxyId, serviceId, method, path, status) {
  try {
    await sql`INSERT INTO request_logs (proxy_id, service_id, method, path, status)
      VALUES (${proxyId}, ${serviceId}, ${method}, ${path}, ${status})`;
  } catch {}
}
async function run(req, ctx) {
  const { serviceId, host, rest } = await ctx.params;
  if (!validId(serviceId) || !validHost(host)) return err(400, "Bad service address");

  const auth = req.headers.get("authorization") || "";
  const key = auth.replace(/^Bearer\s+/i, "").trim();
  if (!key) return err(401, "Missing service key");
  const provided = hashProxyKey(key).toString("hex");
  const keys = await sql`SELECT id, encode(key_hash, 'hex') AS kh FROM service_keys
    WHERE service_id = ${serviceId} AND revoked_at IS NULL`;
  let matchedKeyId = null;
  for (const row of keys) if (safeEqualHex(provided, row.kh)) { matchedKeyId = row.id; break; }
  if (!matchedKeyId) return err(401, "Invalid or revoked service key");

  const [service] = await sql`SELECT s.id AS service_id, s.proxy_id, p.is_active
    FROM services s JOIN proxies p ON p.id = s.proxy_id WHERE s.id = ${serviceId}`;
  if (!service) return err(404, "Service not found");
  const [allowed] = await sql`SELECT host FROM service_hosts
    WHERE service_id = ${serviceId} AND lower(host) = ${host}`;
  if (!allowed) return err(403, "Host is not allowed for this service");
  if (!service.is_active) return err(403, "This proxy is switched off by its owner.");

  const [{ count }] = await sql`SELECT count(*)::int AS count FROM request_logs
    WHERE proxy_id = ${service.proxy_id} AND created_at > now() - interval '1 minute'`;
  if (count >= RATE_LIMIT) return err(429, "Rate limit exceeded", { "retry-after": "60" });

  const parts = Array.isArray(rest) ? rest : [];
  for (const part of parts) {
    let decoded;
    try { decoded = decodeURIComponent(part); } catch { return err(400, "Bad path"); }
    if (decoded.includes("..") || decoded.includes("\\") || decoded.startsWith("//") || /^https?:/i.test(decoded)) return err(400, "Bad path");
  }
  const path = "/" + parts.join("/");
  const search = new URL(req.url).search || "";
  const method = req.method.toUpperCase();
  const hasBody = !["GET", "HEAD"].includes(method);
  let body;
  if (hasBody) {
    body = await readLimited(req.body, MAX_BODY);
    if (body === null) return err(413, "Request too large");
  }

  const [secret] = await sql`SELECT encode(ciphertext, 'hex') AS ciphertext,
    encode(nonce, 'hex') AS nonce, encode(auth_tag, 'hex') AS auth_tag,
    encode(encrypted_dek, 'hex') AS encrypted_dek, key_version
    FROM secrets WHERE proxy_id = ${service.proxy_id}`;
  if (!secret) return err(500, "Token not configured");
  let token;
  try {
    token = openToken({
      ciphertext: Buffer.from(secret.ciphertext, "hex"),
      nonce: Buffer.from(secret.nonce, "hex"),
      authTag: Buffer.from(secret.auth_tag, "hex"),
      encryptedDek: Buffer.from(secret.encrypted_dek, "hex"),
      keyVersion: secret.key_version,
    }, service.proxy_id);
  } catch { return err(500, "Could not decrypt token"); }

  const headers = new Headers();
  const drop = new Set(["host", "authorization", "connection", "content-length",
    "accept-encoding", "x-forwarded-host", "x-forwarded-proto", "x-forwarded-for"]);
  for (const [name, value] of req.headers) if (!drop.has(name.toLowerCase())) headers.set(name, value);
  headers.set("authorization", "Bearer " + token);

  // Host comes only from the matched service_hosts database row, never from request headers.
  let target;
  const testOrigin = process.env.CI === "true" && process.env.NODE_ENV !== "production" ? process.env.TEST_UPSTREAM_ORIGIN : "";
  if (testOrigin) {
    const parsed = new URL(testOrigin);
    if (parsed.protocol !== "http:" || !["127.0.0.1", "localhost"].includes(parsed.hostname)) return err(500, "Invalid test upstream configuration");
    target = parsed.origin + path + search;
  } else {
    target = "https://" + allowed.host + path + search;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let upstream;
  try {
    upstream = await fetch(target, { method, headers, body: hasBody ? body : undefined,
      redirect: "manual", signal: controller.signal });
  } catch {
    clearTimeout(timer);
    await log(service.proxy_id, serviceId, method, path, 502);
    return err(502, "Upstream request failed");
  }

  // Do not expose a Location header or redirect response to the caller.
  if (upstream.status >= 300 && upstream.status < 400) {
    clearTimeout(timer);
    await log(service.proxy_id, serviceId, method, path, 502);
    return err(502, "Upstream redirects are not followed");
  }
  let bytes;
  try {
    bytes = method === "HEAD" ? Buffer.alloc(0) : await readLimited(upstream.body, MAX_RESPONSE);
  } catch {
    controller.abort();
    clearTimeout(timer);
    await log(service.proxy_id, serviceId, method, path, 502);
    return err(502, "Could not read upstream response");
  }
  clearTimeout(timer);
  if (bytes === null) {
    await log(service.proxy_id, serviceId, method, path, 502);
    return err(502, "Upstream response too large");
  }
  const contentType = upstream.headers.get("content-type") || "application/octet-stream";
  const output = /text|json|javascript|xml/i.test(contentType)
    ? bytes.toString("utf8").split(token).join("[REDACTED]") : bytes;
  await log(service.proxy_id, serviceId, method, path, upstream.status);
  try {
    await sql`UPDATE service_keys SET last_used_at = now() WHERE id = ${matchedKeyId}`;
  } catch {}
  const responseHeaders = new Headers({ "content-type": contentType });
  for (const name of ["link", "x-accepted-github-permissions", "x-github-sso", "x-ratelimit-limit", "x-ratelimit-remaining", "x-ratelimit-reset", "x-ratelimit-used", "retry-after"]) {
    const value = upstream.headers.get(name);
    if (value) responseHeaders.set(name, value);
  }
  return new Response(method === "HEAD" ? null : output, { status: upstream.status, headers: responseHeaders });
}
async function handle(req, ctx) {
  try { return await run(req, ctx); }
  catch (error) {
    console.error("service proxy error:", error?.message || error);
    return err(503, "Service temporarily unavailable", { "retry-after": "10" });
  }
}
export { handle as GET, handle as POST, handle as PUT, handle as PATCH,
  handle as DELETE, handle as HEAD, handle as OPTIONS };

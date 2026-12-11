import { sql } from "@/lib/db";
import { openToken } from "@/lib/crypto";
import { hashProxyKey, safeEqualHex } from "@/lib/proxykey";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const METHODS = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"];
const BODY_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const MAX_BODY = 1024 * 1024;
const TIMEOUT_MS = 30_000;

function err(status, message, headers = {}) {
  return Response.json({ error: message }, { status, headers });
}
function validId(id) {
  return typeof id === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
}
function validHost(host) {
  return typeof host === "string" && host.length <= 253 && host === host.toLowerCase() &&
    !host.endsWith(".") && host.split(".").every((p) => p.length > 0 && p.length <= 63 && /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(p));
}
function safeResponseHeaders(upstream) {
  const headers = new Headers();
  for (const name of ["content-type", "cache-control", "etag", "last-modified", "x-github-request-id",
    "x-ratelimit-limit", "x-ratelimit-remaining", "x-ratelimit-reset", "x-ratelimit-resource",
    "retry-after", "link", "location"]) {
    const value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }
  return headers;
}
async function run(req, ctx) {
  const { serviceId, host } = await ctx.params;
  const method = req.method.toUpperCase();
  if (!validId(serviceId) || !validHost(host)) return err(400, "Bad service address");
  if (!METHODS.includes(method)) return err(405, "HTTP method is not supported", { allow: METHODS.join(", ") });

  const auth = req.headers.get("authorization") || "";
  const key = auth.replace(/^Bearer\s+/i, "").trim();
  if (!key) return err(401, "Missing service key");
  const provided = hashProxyKey(key).toString("hex");
  const keys = await sql`SELECT id, encode(key_hash, 'hex') AS kh FROM service_keys
    WHERE service_id = ${serviceId} AND revoked_at IS NULL`;
  let matchedKeyId = null;
  for (const row of keys) if (safeEqualHex(provided, row.kh)) { matchedKeyId = row.id; break; }
  if (!matchedKeyId) return err(401, "Invalid or revoked service key");

  const [service] = await sql`SELECT s.id AS service_id, s.proxy_id, s.automation_template, p.is_active
    FROM services s JOIN proxies p ON p.id = s.proxy_id WHERE s.id = ${serviceId}`;
  if (!service) return err(404, "Service not found");
  const [allowed] = await sql`SELECT host FROM service_hosts
    WHERE service_id = ${serviceId} AND lower(host) = ${host}`;
  const sanityProjectHost = service.automation_template === "sanity" && /^[a-z0-9]{8}\.api\.sanity\.io$/.test(host);
  // Account-level Sanity tokens may access any project the token permits.
  // This narrow hostname rule applies only to the built-in Sanity service.
  if (!allowed && !sanityProjectHost) return err(403, "Host is not allowed for this service");
  const allowedHost = allowed?.host || host;

  if (!service.is_active) return err(403, "This proxy is switched off by its owner.");

  let body;
  if (BODY_METHODS.has(method)) {
    const raw = await req.arrayBuffer();
    if (raw.byteLength > MAX_BODY) return err(413, "Request too large");
    body = raw.byteLength ? raw : undefined;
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

  const params = await ctx.params;
  const segments = Array.isArray(params.rest) ? params.rest : [];
  if (segments.some((part) => part === "." || part === ".." || part.includes("/") || part.includes("\\\\"))) {
    return err(400, "Invalid API path");
  }
  const path = "/" + segments.map((part) => encodeURIComponent(part)).join("/");
  const origin = process.env.TEST_UPSTREAM_ORIGIN || `https://${allowedHost}`;
  let target;
  try {
    const base = new URL(origin);
    if (base.protocol !== "https:" && process.env.TEST_UPSTREAM_ORIGIN !== origin) return err(500, "Invalid upstream configuration");
    target = new URL(path + new URL(req.url).search, base);
    if (target.origin !== base.origin) return err(400, "Invalid API target");
  } catch { return err(400, "Invalid API target"); }

  const headers = new Headers({
    accept: req.headers.get("accept") || "application/vnd.github+json",
    authorization: `Bearer ${token}`,
    "user-agent": "token-proxy-api-forwarder",
  });
  const contentType = req.headers.get("content-type");
  if (body && contentType) headers.set("content-type", contentType);
  const controller = new AbortController();
  let requestExceededLimit = false;
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let upstream;
  try {
    upstream = await fetch(target, {
      method, headers, body, redirect: "manual", signal: controller.signal,
      ...(body ? { duplex: "half" } : {}),
    });
    const responseHeaders = safeResponseHeaders(upstream);
    if (transferMode && isTextual(upstream.headers.get("content-type"))) responseHeaders.delete("content-length");
    let responseBody = method === "HEAD" || [204, 205, 304].includes(upstream.status) ? null : await upstream.arrayBuffer();
    const contentTypeOut = upstream.headers.get("content-type") || "";
    if (responseBody && /^(text\/|application\/(json|xml|javascript)|.*\\+(json|xml))/i.test(contentTypeOut)) {
      const text = Buffer.from(responseBody).toString("utf8").split(token).join("[REDACTED]");
      responseBody = Buffer.from(text);
    }
    await sql`INSERT INTO request_logs (proxy_id, service_id, method, path, status)
      VALUES (${service.proxy_id}, ${serviceId}, ${method}, ${path + new URL(req.url).search}, ${upstream.status})`;
    await sql`UPDATE service_keys SET last_used_at = now() WHERE id = ${matchedKeyId}`;
    return new Response(responseBody, { status: upstream.status, headers: responseHeaders });
  } catch (error) {
    console.error("API forwarding error:", error?.message || error);
    return err(error?.name === "AbortError" ? 504 : 502,
      error?.name === "AbortError" ? "Upstream API request timed out" : "Upstream API request failed");
  } finally {
    clearTimeout(timer);
  }
}

async function handle(req, ctx) {
  try { return await run(req, ctx); }
  catch (error) {
    console.error("service API proxy error:", error?.message || error);
    return err(503, "Service temporarily unavailable", { "retry-after": "10" });
  }
}
export const GET = handle;
export const HEAD = handle;
export const POST = handle;
export const PUT = handle;
export const PATCH = handle;
export const DELETE = handle;

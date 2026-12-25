import { sql } from "@/lib/db";
import { openToken } from "@/lib/crypto";
import { hashProxyKey, safeEqualHex } from "@/lib/proxykey";
import { OracleCredentialError, isOracleHost, parseOracleCredential, signOracleRequest } from "@/lib/oracle";
import { GoogleAuthError, googleAccessToken, parseGoogleCredential } from "@/lib/google";
import { logRequest, markReason, outcome, pathOnly } from "@/lib/reqlog";
import { applyAutomationAuthHeaders, getBuiltInAutomationTemplate, isAiProviderAutomationTemplate } from "@/lib/automation-templates";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const METHODS = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"];
const BODY_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const MAX_BODY = 1024 * 1024;
const DEFAULT_TRANSFER_MAX_BYTES = 1024 * 1024 * 1024;
const TIMEOUT_MS = 30_000;
const DEFAULT_TRANSFER_TIMEOUT_MS = 10 * 60 * 1000;
const MAX_TRANSFER_TIMEOUT_MS = 15 * 60 * 1000;
const TRANSFER_HEADER = "x-token-proxy-transfer";

function transferMaxBytes() {
  const configured = Number(process.env.TRANSFER_MAX_BYTES);
  return Number.isSafeInteger(configured) && configured > 0
    ? Math.min(configured, DEFAULT_TRANSFER_MAX_BYTES)
    : DEFAULT_TRANSFER_MAX_BYTES;
}
function transferTimeoutMs() {
  const configured = Number(process.env.TRANSFER_TIMEOUT_MS);
  return Number.isSafeInteger(configured) && configured > 0
    ? Math.min(configured, MAX_TRANSFER_TIMEOUT_MS)
    : DEFAULT_TRANSFER_TIMEOUT_MS;
}
function err(status, message, headers = {}) {
  return markReason(Response.json({ error: message }, { status, headers }), message);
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
  for (const name of ["content-type", "content-length", "content-disposition", "cache-control", "etag",
    "last-modified", "accept-ranges", "content-range", "x-github-request-id",
    "x-ratelimit-limit", "x-ratelimit-remaining", "x-ratelimit-reset", "x-ratelimit-resource",
    "retry-after", "link", "location"]) {
    const value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }
  return headers;
}
function isGithubDownloadRequest(method, path, accept) {
  if (method !== "GET" && method !== "HEAD") return false;
  if (/^\/repos\/[^/]+\/[^/]+\/releases\/assets\/\d+$/.test(path)) {
    return /application\/octet-stream/i.test(accept || "");
  }
  if (/^\/repos\/[^/]+\/[^/]+\/contents\/.+$/.test(path)) {
    return /application\/vnd\.github\.raw(?:\+json)?/i.test(accept || "");
  }
  return /^\/repos\/[^/]+\/[^/]+\/actions\/artifacts\/\d+\/zip$/.test(path) ||
    /^\/repos\/[^/]+\/[^/]+\/(?:zipball|tarball)(?:\/.*)?$/.test(path);
}
function approvedGithubDownloadUrl(location, testOrigin) {
  let url;
  try { url = new URL(location); } catch { return null; }
  if (url.username || url.password || url.hash) return null;
  // CI may use a local mock origin. It is accepted only when it is exactly the
  // configured test upstream origin; production always requires HTTPS.
  if (testOrigin && url.origin === testOrigin) return url;
  if (url.protocol !== "https:" || url.port && url.port !== "443") return null;
  const host = url.hostname.toLowerCase();
  const exactHosts = new Set([
    "release-assets.githubusercontent.com",
    "codeload.github.com",
    "raw.githubusercontent.com",
    "objects.githubusercontent.com",
    "objects-origin.githubusercontent.com",
    "github-releases.githubusercontent.com",
    "github-registry-files.githubusercontent.com",
  ]);
  if (exactHosts.has(host) || /^[a-z0-9-]+\.blob\.core\.windows\.net$/.test(host)) return url;
  return null;
}
function isTextual(contentType) {
  return /^(text\/|application\/(json|xml|javascript|x-www-form-urlencoded)|.*\+(json|xml))/i.test(contentType || "");
}

// Count bytes as they pass. This wrapper never buffers the complete body and also
// enforces the limit when Content-Length is absent or deliberately omitted.
function limitedStream(source, maxBytes, onLimit, onDone = () => {}) {
  if (!source) return null;
  const reader = source.getReader();
  let total = 0;
  let finished = false;
  const done = () => {
    if (finished) return;
    finished = true;
    onDone();
  };
  return new ReadableStream({
    async pull(controller) {
      try {
        const { done: ended, value } = await reader.read();
        if (ended) {
          done();
          controller.close();
          return;
        }
        total += value.byteLength;
        if (total > maxBytes) {
          onLimit();
          await reader.cancel("Transfer size limit exceeded").catch(() => {});
          done();
          controller.error(new RangeError("Transfer size limit exceeded"));
          return;
        }
        controller.enqueue(value);
      } catch (error) {
        done();
        controller.error(error);
      }
    },
    async cancel(reason) {
      try { await reader.cancel(reason); } finally { done(); }
    },
  });
}

// Redact a token across chunk boundaries while retaining only a short tail.
function redactTextStream(source, token) {
  if (!source || !token) return source;
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let pending = "";
  const keep = Math.max(0, token.length - 1);
  return source.pipeThrough(new TransformStream({
    transform(chunk, controller) {
      const decoded = decoder.decode(chunk, { stream: true });
      const combined = pending + decoded;
      let splitAt = Math.max(0, combined.length - keep);
      // Do not cut through a possible token prefix at the chunk boundary.
      for (let overlap = Math.min(keep, splitAt); overlap > 0; overlap--) {
        if (token.startsWith(combined.slice(splitAt - overlap, splitAt))) {
          splitAt -= overlap;
          break;
        }
      }
      const safe = combined.slice(0, splitAt).split(token).join("[REDACTED]");
      pending = combined.slice(splitAt);
      if (safe) controller.enqueue(encoder.encode(safe));
    },
    flush(controller) {
      const rest = (pending + decoder.decode()).split(token).join("[REDACTED]");
      if (rest) controller.enqueue(encoder.encode(rest));
    },
  }));
}

async function run(req, ctx) {
  const { serviceId, host } = await ctx.params;
  const method = req.method.toUpperCase();
  if (!validId(serviceId) || !validHost(host)) return err(400, "Bad service address");
  if (!METHODS.includes(method)) return err(405, "HTTP method is not supported", { allow: METHODS.join(", ") });

  const transferMode = req.headers.get(TRANSFER_HEADER) === "stream";
  const maxTransferBytes = transferMaxBytes();
  const auth = req.headers.get("authorization") || "";
  const bearer = auth.replace(/^Bearer\s+/i, "").trim();
  // Google's own clients send their key as x-goog-api-key. Only the Gemini service accepts it there.
  const googleKey = bearer ? "" : (req.headers.get("x-goog-api-key") || "").trim();
  const key = bearer || googleKey;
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
  if (googleKey && service.automation_template !== "gemini") return err(401, "Missing service key");
  if (service.automation_template === "ssh") return err(400, "The SSH automation service only runs ssh commands. Use command mode.");
  const aiProvider = isAiProviderAutomationTemplate(service.automation_template) ? getBuiltInAutomationTemplate(service.automation_template) : null;
  if (aiProvider && host !== aiProvider.host) return err(403, "Host is not allowed for this service");
  const [allowed] = await sql`SELECT host FROM service_hosts
    WHERE service_id = ${serviceId} AND lower(host) = ${host}`;
  const sanityProjectHost = service.automation_template === "sanity" && /^[a-z0-9]{8}\.api\.sanity\.io$/.test(host);
  const sanityCdnHost = service.automation_template === "sanity" && host === "cdn.sanity.io";
  const githubUploadHost = service.automation_template === "github" && host === "uploads.github.com";
  const oracle = service.automation_template === "oracle";
  const oracleHost = oracle && isOracleHost(host);
  // Account-level Sanity tokens may access any project the token permits.
  // Asset CDN access is read-only and never receives the Sanity API token.
  // Oracle Cloud endpoints are regional: any *.oraclecloud.com host is accepted.
  if (!allowed && !sanityProjectHost && !sanityCdnHost && !githubUploadHost && !oracleHost) return err(403, "Host is not allowed for this service");
  if (oracle && transferMode) return err(400, "Streaming transfer mode is not supported by the Oracle automation service. Send the request without x-token-proxy-transfer (1 MiB body limit), or use the oci CLI in command mode.");
  if (sanityCdnHost && !["GET", "HEAD"].includes(method)) return err(405, "Sanity CDN access is read-only");
  const allowedHost = allowed?.host || host;

  if (!service.is_active) return err(403, "This proxy is switched off by its owner.");

  const incomingContentLength = req.headers.get("content-length");
  const contentLength = Number(incomingContentLength);
  if (BODY_METHODS.has(method) && Number.isSafeInteger(contentLength) && contentLength >= 0) {
    const limit = transferMode ? maxTransferBytes : MAX_BODY;
    if (contentLength > limit) return err(413, transferMode ? "Transfer exceeds the configured size limit" : "Request too large");
  }

  let token = null;
  if (!sanityCdnHost) {
    const [secret] = await sql`SELECT encode(ciphertext, 'hex') AS ciphertext,
      encode(nonce, 'hex') AS nonce, encode(auth_tag, 'hex') AS auth_tag,
      encode(encrypted_dek, 'hex') AS encrypted_dek, key_version
      FROM secrets WHERE proxy_id = ${service.proxy_id}`;
    if (!secret) return err(500, "Token not configured");
    try {
      token = openToken({
        ciphertext: Buffer.from(secret.ciphertext, "hex"),
        nonce: Buffer.from(secret.nonce, "hex"),
        authTag: Buffer.from(secret.auth_tag, "hex"),
        encryptedDek: Buffer.from(secret.encrypted_dek, "hex"),
        keyVersion: secret.key_version,
      }, service.proxy_id);
    } catch { return err(500, "Could not decrypt token"); }
  }
  // A connected Google account is stored as a refresh token. Swap it for a fresh
  // one-hour access token here; neither token is ever shown to the agent.
  const googleCredential = token ? parseGoogleCredential(token) : null;
  if (googleCredential) {
    try { token = await googleAccessToken(googleCredential); }
    catch (error) {
      if (error instanceof GoogleAuthError) return err(401, "Google connection problem: " + error.message);
      throw error;
    }
  }
  let oracleCredential = null;
  if (oracle) {
    try { oracleCredential = parseOracleCredential(token); }
    catch (error) {
      if (error instanceof OracleCredentialError) return err(400, "Oracle credential is not valid: " + error.message);
      throw error;
    }
  }

  const params = await ctx.params;
  const segments = Array.isArray(params.rest) ? params.rest : [];
  if (segments.some((part) => part === "." || part === ".." || part.includes("/") || part.includes("\\\\"))) {
    return err(400, "Invalid API path");
  }
  const path = "/" + segments.map((part) => encodeURIComponent(part).replace(/%(25)?3A/gi, ":")).join("/");
  const origin = process.env.TEST_UPSTREAM_ORIGIN || `https://${allowedHost}`;
  let target;
  try {
    const base = new URL(origin);
    if (base.protocol !== "https:" && process.env.TEST_UPSTREAM_ORIGIN !== origin) return err(500, "Invalid upstream configuration");
    target = new URL(path + new URL(req.url).search, base);
    if (target.origin !== base.origin) return err(400, "Invalid API target");
  } catch { return err(400, "Invalid API target"); }

  const headers = new Headers({
    accept: req.headers.get("accept") || (sanityCdnHost ? "*/*" : (oracle || googleCredential) ? "application/json" : "application/vnd.github+json"),
    "user-agent": "token-proxy-api-forwarder",
  });
  // Oracle requests are signed below, once the body is known; they never carry a bearer token.
  if (token && !oracle) applyAutomationAuthHeaders(headers, service.automation_template, token, path);
  // InstaBox rejects lifecycle calls without an Idempotency-Key, and MCP callers cannot set headers.
  if (service.automation_template === "instabox" && method !== "GET" && method !== "HEAD") {
    headers.set("idempotency-key", req.headers.get("idempotency-key") || crypto.randomUUID());
    const confirm = req.headers.get("x-confirm-delete");
    if (confirm) headers.set("x-confirm-delete", confirm);
  }
  const contentType = req.headers.get("content-type");
  if (BODY_METHODS.has(method) && contentType) headers.set("content-type", contentType);
  if (transferMode && BODY_METHODS.has(method) && incomingContentLength !== null) headers.set("content-length", incomingContentLength);
  if (transferMode) {
    for (const name of ["content-disposition", "content-range", "content-encoding", "range"]) {
      const value = req.headers.get(name);
      if (value) headers.set(name, value);
    }
  }

  const controller = new AbortController();
  let requestExceededLimit = false;
  const timer = setTimeout(() => controller.abort(), transferMode ? transferTimeoutMs() : TIMEOUT_MS);
  let upstream;
  try {
    let body;
    if (BODY_METHODS.has(method)) {
      if (transferMode) {
        body = limitedStream(req.body, maxTransferBytes, () => { requestExceededLimit = true; controller.abort(); });
      } else {
        const raw = await req.arrayBuffer();
        if (raw.byteLength > MAX_BODY) return err(413, "Request too large");
        body = raw.byteLength ? raw : undefined;
      }
    }
    if (oracleCredential) signOracleRequest({ method, url: target, headers, body, credential: oracleCredential });
    upstream = await fetch(target, {
      method, headers, body, redirect: "manual", signal: controller.signal,
      ...(body && typeof body.getReader === "function" ? { duplex: "half" } : {}),
    });

    // Only the documented GitHub binary-download endpoints may trigger an
    // internal redirect. Never forward the GitHub token to the signed asset URL.
    if (service.automation_template === "github" && transferMode &&
        isGithubDownloadRequest(method, path, headers.get("accept")) &&
        [301, 302, 303, 307, 308].includes(upstream.status)) {
      let redirects = 0;
      while ([301, 302, 303, 307, 308].includes(upstream.status) && redirects < 3) {
        const location = upstream.headers.get("location");
        const testOrigin = process.env.TEST_UPSTREAM_ORIGIN ? origin : null;
        const redirectTarget = location && approvedGithubDownloadUrl(location, testOrigin);
        if (!redirectTarget) break;
        await upstream.body?.cancel().catch(() => {});
        const downloadHeaders = new Headers();
        const accept = req.headers.get("accept");
        const range = req.headers.get("range");
        if (accept) downloadHeaders.set("accept", accept);
        if (range) downloadHeaders.set("range", range);
        downloadHeaders.set("user-agent", "token-proxy-api-forwarder");
        upstream = await fetch(redirectTarget, {
          method,
          headers: downloadHeaders,
          redirect: "manual",
          signal: controller.signal,
        });
        redirects++;
      }
    }
    const responseHeaders = safeResponseHeaders(upstream);
    if (transferMode && isTextual(upstream.headers.get("content-type"))) responseHeaders.delete("content-length");
    if (transferMode && upstream.headers.has("content-length")) {
      const upstreamLength = Number(upstream.headers.get("content-length"));
      if (Number.isFinite(upstreamLength) && upstreamLength > maxTransferBytes) {
        await upstream.body?.cancel().catch(() => {});
        clearTimeout(timer);
        return err(413, "Upstream response exceeds the configured transfer size limit");
      }
    }

    const noBody = method === "HEAD" || [204, 205, 304].includes(upstream.status);
    let responseBody = null;
    if (!noBody && upstream.body) {
      if (transferMode) {
        let stream = upstream.body;
        if (isTextual(upstream.headers.get("content-type"))) stream = redactTextStream(stream, token);
        responseBody = limitedStream(stream, maxTransferBytes, () => controller.abort(), () => clearTimeout(timer));
      } else {
        const responseBytes = await upstream.arrayBuffer();
        if (isTextual(upstream.headers.get("content-type")) && token) {
          const redacted = Buffer.from(responseBytes).toString("utf8").split(token).join("[REDACTED]");
          responseBody = Buffer.from(redacted);
        } else {
          responseBody = responseBytes;
        }
        clearTimeout(timer);
      }
    } else {
      clearTimeout(timer);
    }

    await sql`INSERT INTO request_logs (proxy_id, service_id, method, path, status)
      VALUES (${service.proxy_id}, ${serviceId}, ${method}, ${path + new URL(req.url).search}, ${upstream.status})`;
    await sql`UPDATE service_keys SET last_used_at = now() WHERE id = ${matchedKeyId}`;
    return new Response(responseBody, { status: upstream.status, headers: responseHeaders });
  } catch (error) {
    clearTimeout(timer);
    console.error("API forwarding error:", error?.message || error);
    if (requestExceededLimit || error instanceof RangeError || error?.cause instanceof RangeError) return err(413, "Transfer exceeds the configured size limit");
    return err(error?.name === "AbortError" ? 504 : 502,
      error?.name === "AbortError" ? "Upstream API request timed out" : "Upstream API request failed");
  } finally {
    if (!upstream?.body || upstream.body.locked === false && !transferMode) clearTimeout(timer);
  }
}

async function handle(req, ctx) {
  const started = Date.now();
  let res;
  let thrown;
  try { res = await run(req, ctx); }
  catch (error) {
    thrown = error;
    console.error("service API proxy error:", error?.message || error);
    res = err(503, "Service temporarily unavailable", { "retry-after": "10" });
  }
  try {
    const p = await ctx.params;
    const rest = Array.isArray(p?.rest) ? "/" + p.rest.join("/") : "";
    logRequest({
      route: "forward", serviceId: p?.serviceId, host: p?.host, method: req.method,
      path: pathOnly(rest), queryChars: (new URL(req.url).search || "").length,
      transfer: req.headers.get(TRANSFER_HEADER) === "stream",
      ...outcome(res), ...(thrown ? { exception: String(thrown?.message || thrown).slice(0, 200) } : {}),
      ms: Date.now() - started,
    });
  } catch {}
  return res;
}
export const GET = handle;
export const HEAD = handle;
export const POST = handle;
export const PUT = handle;
export const PATCH = handle;
export const DELETE = handle;

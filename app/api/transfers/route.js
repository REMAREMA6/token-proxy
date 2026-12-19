import { createHash } from "node:crypto";
import { sql } from "@/lib/db";
import { openToken } from "@/lib/crypto";
import { hashProxyKey, safeEqualHex } from "@/lib/proxykey";
import { applyAutomationAuthHeaders, getBuiltInAutomationTemplate, isAiProviderAutomationTemplate } from "@/lib/automation-templates";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Streams an authenticated source provider response directly into a separately authorized destination.

const MAX_BYTES = Math.min(
  Number.isSafeInteger(Number(process.env.TRANSFER_MAX_BYTES)) && Number(process.env.TRANSFER_MAX_BYTES) > 0
    ? Number(process.env.TRANSFER_MAX_BYTES) : 1024 * 1024 * 1024,
  1024 * 1024 * 1024,
);
const TIMEOUT_MS = Math.min(
  Number.isSafeInteger(Number(process.env.TRANSFER_TIMEOUT_MS)) && Number(process.env.TRANSFER_TIMEOUT_MS) > 0
    ? Number(process.env.TRANSFER_TIMEOUT_MS) : 10 * 60 * 1000,
  15 * 60 * 1000,
);
const MAX_CONTROL_BODY = 32 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function error(status, message) {
  return Response.json({ error: message }, { status });
}
function validHost(host) {
  return typeof host === "string" && host.length <= 253 && host === host.toLowerCase() &&
    !host.endsWith(".") && host.split(".").every((part) =>
      part.length > 0 && part.length <= 63 && /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(part));
}
function validPath(path) {
  // URL parsing silently drops tabs and newlines, which can turn a path into another host.
  if (typeof path !== "string" || /[\u0000-\u0020\u007f]/.test(path) || !path.startsWith("/") || path.startsWith("//") ||
      path.length > 4096 || path.includes("#") || path.includes("\\")) return false;
  try {
    const decoded = decodeURIComponent(path);
    return !decoded.includes("\\") && !decoded.split(/[/?]/).some((part) => part === "." || part === "..") && !decoded.startsWith("//");
  } catch { return false; }
}
function allowedByTemplate(service, host, role) {
  if (service.automation_template === "sanity") {
    return (host === "cdn.sanity.io" && role === "source") ||
      (host.split(".").length === 4 && host.endsWith(".api.sanity.io") && /^[a-z0-9]{8}$/.test(host.split(".")[0])) ||
      host === "api.sanity.io";
  }
  if (service.automation_template === "github") {
    return host === "api.github.com" || role === "destination" && host === "uploads.github.com";
  }
  if (service.automation_template === "cloudflare") return host === "api.cloudflare.com";
  return false;
}
async function authorize(serviceId, key, host, role) {
  if (!UUID.test(serviceId || "") || typeof key !== "string" || !/^px_live_[A-Za-z0-9_-]{16,200}$/.test(key) || !validHost(host)) {
    return { error: error(400, "Invalid service credentials or host") };
  }
  const digest = hashProxyKey(key).toString("hex");
  const keys = await sql`SELECT id, encode(key_hash, 'hex') AS kh FROM service_keys
    WHERE service_id = ${serviceId} AND revoked_at IS NULL`;
  let keyId = null;
  for (const row of keys) if (safeEqualHex(digest, row.kh)) { keyId = row.id; break; }
  if (!keyId) return { error: error(401, "Invalid or revoked service key") };

  const [service] = await sql`SELECT s.id, s.user_id, s.proxy_id, s.automation_template, p.is_active
    FROM services s JOIN proxies p ON p.id = s.proxy_id WHERE s.id = ${serviceId}`;
  if (!service) return { error: error(404, "Service not found") };
  if (!service.is_active) return { error: error(403, "Service is switched off") };
  if (isAiProviderAutomationTemplate(service.automation_template)) {
    const provider = getBuiltInAutomationTemplate(service.automation_template);
    if (!provider || host !== provider.host) return { error: error(403, "Host is not allowed for this service") };
  }
  const [hostRow] = await sql`SELECT host FROM service_hosts
    WHERE service_id = ${serviceId} AND lower(host) = ${host}`;
  if (!hostRow && !allowedByTemplate(service, host, role)) return { error: error(403, "Host is not allowed for this service") };
  if (service.automation_template === "sanity" && host === "cdn.sanity.io" && role !== "source") {
    return { error: error(403, "Sanity CDN is read-only") };
  }

  let token = null;
  if (!(service.automation_template === "sanity" && host === "cdn.sanity.io")) {
    const [secret] = await sql`SELECT encode(ciphertext, 'hex') AS ciphertext,
      encode(nonce, 'hex') AS nonce, encode(auth_tag, 'hex') AS auth_tag,
      encode(encrypted_dek, 'hex') AS encrypted_dek, key_version
      FROM secrets WHERE proxy_id = ${service.proxy_id}`;
    if (!secret) return { error: error(500, "Provider credential is not configured") };
    try {
      token = openToken({
        ciphertext: Buffer.from(secret.ciphertext, "hex"),
        nonce: Buffer.from(secret.nonce, "hex"),
        authTag: Buffer.from(secret.auth_tag, "hex"),
        encryptedDek: Buffer.from(secret.encrypted_dek, "hex"),
        keyVersion: secret.key_version,
      }, service.proxy_id);
    } catch { return { error: error(500, "Could not decrypt provider credential") }; }
  }
  await sql`UPDATE service_keys SET last_used_at = now() WHERE id = ${keyId}`;
  return { service, token };
}
function upstreamUrl(host, path) {
  const testOrigin = process.env.TEST_UPSTREAM_ORIGIN;
  const base = new URL(testOrigin || `https://${host}`);
  const url = new URL(path, base);
  if (url.origin !== base.origin) throw new Error("Transfer path changed the target host");
  return url;
}
function approvedGithubDownload(url) {
  const testOrigin = process.env.TEST_UPSTREAM_ORIGIN;
  if (testOrigin && url.origin === testOrigin) return true;
  if (url.protocol !== "https:" || url.username || url.password || url.hash || (url.port && url.port !== "443")) return false;
  const host = url.hostname.toLowerCase();
  return new Set([
    "release-assets.githubusercontent.com", "codeload.github.com", "raw.githubusercontent.com",
    "objects.githubusercontent.com", "objects-origin.githubusercontent.com",
    "github-releases.githubusercontent.com", "github-registry-files.githubusercontent.com",
  ]).has(host) || host.endsWith(".blob.core.windows.net") && host.split(".").length === 5;
}
function hashAndLimit(source, maxBytes, controller, onLimit = () => {}) {
  const reader = source.getReader();
  const hash = createHash("sha256");
  let bytes = 0;
  let ended = false;
  let settle, fail;
  const completion = new Promise((resolve, reject) => { settle = resolve; fail = reject; });
  completion.catch(() => {});
  const stream = new ReadableStream({
    async pull(target) {
      try {
        const part = await reader.read();
        if (part.done) {
          ended = true;
          settle();
          target.close();
          return;
        }
        bytes += part.value.byteLength;
        if (bytes > maxBytes) {
          onLimit();
          await reader.cancel("Transfer size limit exceeded").catch(() => {});
          controller.abort();
          const limitError = new RangeError("Transfer size limit exceeded");
          fail(limitError);
          target.error(limitError);
          return;
        }
        hash.update(part.value);
        target.enqueue(part.value);
      } catch (e) { fail(e); target.error(e); }
    },
    async cancel(reason) {
      try { await reader.cancel(reason); } finally { ended = true; fail(new Error("Transfer stream cancelled")); }
    },
  });
  return { stream, completion, result: () => ({ bytes, sha256: ended ? hash.digest("hex") : null }) };
}

async function readControlBody(req) {
  const declared = Number(req.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_CONTROL_BODY) return null;
  if (!req.body) return null;
  const reader = req.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > MAX_CONTROL_BODY) {
        await reader.cancel("Control body too large").catch(() => {});
        return null;
      }
      chunks.push(part.value);
    }
    const bytes = Buffer.concat(chunks.map((part) => Buffer.from(part)));
    return JSON.parse(bytes.toString("utf8"));
  } catch { return null; }
}

// The transfer control request is deliberately small; file bytes never enter this JSON body.
export async function POST(req) {
  const input = await readControlBody(req);
  if (!input) return error(400, "Request body must be valid JSON and no larger than 32 KiB");
  if (!input || typeof input !== "object" || Array.isArray(input) ||
      Object.keys(input).some((key) => !["source", "destination"].includes(key)) ||
      !input.source || !input.destination) return error(400, "Provide source and destination objects");
  const { source, destination } = input;
  if (!["source", "destination"].every((role) => {
    const item = role === "source" ? source : destination;
    return item && typeof item === "object" && !Array.isArray(item) &&
      Object.keys(item).every((key) => ["service_id", "service_key", "host", "path", "method"].includes(key)) &&
      typeof item.service_id === "string" && typeof item.service_key === "string" &&
      typeof item.host === "string" && typeof item.path === "string" && validPath(item.path) &&
      (item.method === undefined || ["POST", "PUT"].includes(item.method));
  })) return error(400, "Each endpoint requires service_id, service_key, host and an absolute API path; destination method may be POST or PUT");
  if (source.service_id === destination.service_id) return error(400, "Source and destination must be different services");

  const [src, dst] = await Promise.all([
    authorize(source.service_id, source.service_key, source.host, "source"),
    authorize(destination.service_id, destination.service_key, destination.host, "destination"),
  ]);
  if (src.error) return src.error;
  if (dst.error) return dst.error;
  if (src.service.user_id !== dst.service.user_id) return error(403, "Source and destination services must have the same owner");

  const sourceUrl = upstreamUrl(source.host, source.path);
  const destinationUrl = upstreamUrl(destination.host, destination.path);
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
  let sourceResponse;
  let exceededLimit = false;
  try {
    const sourcePath = source.path.split("?")[0];
    let sourceAccept = "*/*";
    if (src.service.automation_template === "github") {
      sourceAccept = sourcePath.includes("/releases/assets/")
        ? "application/octet-stream"
        : sourcePath.includes("/contents/")
          ? "application/vnd.github.raw+json" : "application/vnd.github+json";
    }
    const sourceHeaders = new Headers({ accept: sourceAccept, "accept-encoding": "identity", "user-agent": "token-proxy-transfer" });
    applyAutomationAuthHeaders(sourceHeaders, src.service.automation_template, src.token);
    sourceResponse = await fetch(sourceUrl, { method: "GET", headers: sourceHeaders, redirect: "manual", signal: abort.signal });
    if (src.service.automation_template === "github" && [301, 302, 303, 307, 308].includes(sourceResponse.status)) {
      let hops = 0;
      while ([301, 302, 303, 307, 308].includes(sourceResponse.status) && hops < 3) {
        const location = sourceResponse.headers.get("location");
        let redirected;
        try { redirected = location ? new URL(location, sourceUrl) : null; } catch { redirected = null; }
        if (!redirected || !approvedGithubDownload(redirected)) break;
        await sourceResponse.body?.cancel().catch(() => {});
        sourceResponse = await fetch(redirected, { method: "GET", headers: { "user-agent": "token-proxy-transfer" }, redirect: "manual", signal: abort.signal });
        hops++;
      }
    }
    if (!sourceResponse.ok) {
      await sourceResponse.body?.cancel().catch(() => {});
      return error(502, `Source provider returned HTTP ${sourceResponse.status}`);
    }
    const sourceLengthHeader = sourceResponse.headers.get("content-length");
    const sourceLength = sourceLengthHeader === null ? null : Number(sourceLengthHeader);
    if (sourceLength !== null && (!Number.isSafeInteger(sourceLength) || sourceLength < 0 || sourceLength > MAX_BYTES)) {
      await sourceResponse.body?.cancel().catch(() => {});
      return error(413, "Source exceeds the configured transfer size limit");
    }
    if (!sourceResponse.body) return error(502, "Source provider returned no file body");

    const destinationHeaders = new Headers({
      "content-type": sourceResponse.headers.get("content-type") || "application/octet-stream",
      "user-agent": "token-proxy-transfer",
    });
    applyAutomationAuthHeaders(destinationHeaders, dst.service.automation_template, dst.token);
    if (sourceLength !== null) destinationHeaders.set("content-length", String(sourceLength));
    const limited = hashAndLimit(sourceResponse.body, MAX_BYTES, abort, () => { exceededLimit = true; });
    const destinationResponse = await fetch(destinationUrl, {
      method: destination.method || "PUT", headers: destinationHeaders, body: limited.stream,
      duplex: "half", redirect: "manual", signal: abort.signal,
    });
    if (!destinationResponse.ok) {
      await destinationResponse.body?.cancel().catch(() => {});
      return error(502, `Destination provider returned HTTP ${destinationResponse.status}`);
    }
    await destinationResponse.body?.cancel().catch(() => {});
    // The destination can answer before the source stream reports its end.
    await Promise.race([limited.completion, new Promise((_, reject) => {
      const timedOut = () => reject(Object.assign(new Error("Transfer timed out"), { name: "AbortError" }));
      if (abort.signal.aborted) timedOut();
      else abort.signal.addEventListener("abort", timedOut, { once: true });
    })]);
    const integrity = limited.result();
    if (integrity.sha256 === null || sourceLength !== null && integrity.bytes !== sourceLength) {
      return error(502, "Transfer byte count did not match the source response");
    }
    await sql`INSERT INTO request_logs (proxy_id, service_id, method, path, status)
      VALUES (${src.service.proxy_id}, ${source.service_id}, 'GET', ${source.path.split("?")[0]}, ${sourceResponse.status})`;
    await sql`INSERT INTO request_logs (proxy_id, service_id, method, path, status)
      VALUES (${dst.service.proxy_id}, ${destination.service_id}, ${destination.method || "PUT"}, ${destination.path.split("?")[0]}, ${destinationResponse.status})`;
    return Response.json({
      ok: true,
      source_status: sourceResponse.status,
      destination_status: destinationResponse.status,
      bytes_transferred: integrity.bytes,
      sha256: integrity.sha256,
      byte_count_verified: sourceLength !== null && integrity.bytes === sourceLength,
      checksum_verified: false,
    });
  } catch (e) {
    if (exceededLimit || e instanceof RangeError || e?.cause instanceof RangeError) return error(413, "Transfer exceeds the configured size limit");
    return error(e?.name === "AbortError" ? 504 : 502, e?.name === "AbortError" ? "Transfer timed out" : "Provider transfer failed");
  } finally {
    abort.abort();
    clearTimeout(timer);
    if (sourceResponse?.body && !sourceResponse.body.locked) await sourceResponse.body.cancel().catch(() => {});
  }
}

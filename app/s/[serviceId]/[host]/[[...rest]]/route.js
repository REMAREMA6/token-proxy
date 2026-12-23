import { createReadStream } from "node:fs";
import { unlink } from "node:fs/promises";
import { Readable } from "node:stream";
import { sql } from "@/lib/db";
import { openToken } from "@/lib/crypto";
import { hashProxyKey, safeEqualHex } from "@/lib/proxykey";
import { runCommand, validateCommandRequest } from "@/lib/command-runner";
import { logRequest, markReason, outcome } from "@/lib/reqlog";
import { isOracleHost } from "@/lib/oracle";
import { isAiProviderAutomationTemplate } from "@/lib/automation-templates";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 600;
const RATE_LIMIT = 120;
const MAX_BODY = 64 * 1024;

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
async function log(proxyId, serviceId, command, status) {
  try {
    await sql`INSERT INTO request_logs (proxy_id, service_id, method, path, status)
      VALUES (${proxyId}, ${serviceId}, 'COMMAND', ${command}, ${status})`;
  } catch {}
}
async function run(req, ctx) {
  const { serviceId, host } = await ctx.params;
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

  const [service] = await sql`SELECT s.id AS service_id, s.proxy_id, s.automation_template, p.is_active
    FROM services s JOIN proxies p ON p.id = s.proxy_id WHERE s.id = ${serviceId}`;
  if (!service) return err(404, "Service not found");
  if (isAiProviderAutomationTemplate(service.automation_template)) {
    return err(400, "This built-in provider automation supports API requests only. Use /api/forward/<service_id>/<host>/<api-path> or MCP proxy_request in api mode.");
  }
  const [allowed] = await sql`SELECT host FROM service_hosts
    WHERE service_id = ${serviceId} AND lower(host) = ${host}`;
  const sanityProjectHost = service.automation_template === "sanity" && /^[a-z0-9]{8}\.api\.sanity\.io$/.test(host);
  // Oracle Cloud endpoints are regional (<service>.<region>.oraclecloud.com).
  const oracleHost = service.automation_template === "oracle" && isOracleHost(host);
  // Account-level Sanity tokens may access any project the token permits.
  // These narrow hostname rules apply only to the built-in Sanity and Oracle services.
  if (!allowed && !sanityProjectHost && !oracleHost) return err(403, "Host is not allowed for this service");
  const allowedHost = allowed?.host || host;

  if (!service.is_active) return err(403, "This proxy is switched off by its owner.");

  const [{ count }] = await sql`SELECT count(*)::int AS count FROM request_logs
    WHERE proxy_id = ${service.proxy_id} AND created_at > now() - interval '1 minute'`;
  if (count >= RATE_LIMIT) return err(429, "Rate limit exceeded", { "retry-after": "60" });

  const raw = await req.arrayBuffer();
  if (raw.byteLength > MAX_BODY) return err(413, "Request too large");
  let body;
  try { body = JSON.parse(Buffer.from(raw).toString("utf8")); } catch { return err(400, "Bad JSON"); }
  const invalid = validateCommandRequest(body);
  if (invalid) return err(400, invalid);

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

  let result;
  try {
    result = await runCommand({ ...body, token, host: allowedHost, template: service.automation_template });
  } catch (error) {
    console.error("command proxy error:", error?.message || error);
    await log(service.proxy_id, serviceId, body.command, 500);
    return err(500, "Command could not be started");
  }
  await log(service.proxy_id, serviceId, body.command, result.exit_code === 0 ? 200 : 400);
  try { await sql`UPDATE service_keys SET last_used_at = now() WHERE id = ${matchedKeyId}`; } catch {}
  if (result.archive_path) {
    const archivePath = result.archive_path;
    const stream = createReadStream(archivePath);
    stream.once("close", () => { void unlink(archivePath).catch(() => {}); });
    stream.once("error", () => { void unlink(archivePath).catch(() => {}); });
    return new Response(Readable.toWeb(stream), {
      headers: {
        "content-type": "application/gzip",
        "content-length": String(result.archive_bytes),
        "content-disposition": 'attachment; filename="command-files.tar.gz"',
        "cache-control": "no-store",
        "x-token-proxy-exit-code": String(result.exit_code),
      },
    });
  }
  return Response.json(result);
}
async function handle(req, ctx) {
  const started = Date.now();
  let res;
  let thrown;
  if (req.method !== "POST") res = err(405, "Use POST to submit a command", { allow: "POST" });
  else {
    try { res = await run(req, ctx); }
    catch (error) {
      thrown = error;
      console.error("service proxy error:", error?.message || error);
      res = err(503, "Service temporarily unavailable", { "retry-after": "10" });
    }
  }
  try {
    const p = await ctx.params;
    logRequest({
      route: "command", serviceId: p?.serviceId, host: p?.host, method: req.method,
      ...outcome(res), ...(thrown ? { exception: String(thrown?.message || thrown).slice(0, 200) } : {}),
      ms: Date.now() - started,
    });
  } catch {}
  return res;
}
export { handle as POST };

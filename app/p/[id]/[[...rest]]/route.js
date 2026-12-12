import { createReadStream } from "node:fs";
import { unlink } from "node:fs/promises";
import { Readable } from "node:stream";
import { sql } from "@/lib/db";
import { openToken } from "@/lib/crypto";
import { hashProxyKey, safeEqualHex } from "@/lib/proxykey";
import { runCommand, validateCommandRequest } from "@/lib/command-runner";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 600;
const RATE_LIMIT = 120;
const MAX_BODY = 64 * 1024;
function err(status, message, headers = {}) { return Response.json({ error: message }, { status, headers }); }

async function run(req, ctx) {
  const { id } = await ctx.params;
  const [proxy] = await sql`SELECT id, host, is_active FROM proxies WHERE id = ${id}`;
  if (!proxy) return err(404, "Proxy not found");
  const auth = req.headers.get("authorization") || "";
  const key = auth.replace(/^Bearer\s+/i, "").trim();
  if (!key) return err(401, "Missing proxy key");
  const provided = hashProxyKey(key).toString("hex");
  const activeKeys = await sql`SELECT encode(key_hash, 'hex') AS kh FROM proxy_keys
    WHERE proxy_id = ${id} AND revoked_at IS NULL`;
  let valid = false;
  for (const row of activeKeys) if (safeEqualHex(provided, row.kh)) { valid = true; break; }
  if (!valid) return err(401, "Invalid or revoked proxy key");
  if (!proxy.is_active) return err(403, "This proxy is switched off by its owner.");
  if (typeof proxy.host !== "string" || !proxy.host) return err(403, "This proxy has no allowed host.");

  const [{ count }] = await sql`SELECT count(*)::int AS count FROM request_logs
    WHERE proxy_id = ${id} AND created_at > now() - interval '1 minute'`;
  if (count >= RATE_LIMIT) return err(429, "Rate limit exceeded", { "retry-after": "60" });
  const raw = await req.arrayBuffer();
  if (raw.byteLength > MAX_BODY) return err(413, "Request too large");
  let body;
  try { body = JSON.parse(Buffer.from(raw).toString("utf8")); } catch { return err(400, "Bad JSON"); }
  const invalid = validateCommandRequest(body);
  if (invalid) return err(400, invalid);

  const [secret] = await sql`SELECT encode(ciphertext, 'hex') AS ciphertext,
    encode(nonce, 'hex') AS nonce, encode(auth_tag, 'hex') AS auth_tag,
    encode(encrypted_dek, 'hex') AS encrypted_dek, key_version FROM secrets WHERE proxy_id = ${id}`;
  if (!secret) return err(500, "Token not configured");
  let token;
  try {
    token = openToken({
      ciphertext: Buffer.from(secret.ciphertext, "hex"), nonce: Buffer.from(secret.nonce, "hex"),
      authTag: Buffer.from(secret.auth_tag, "hex"), encryptedDek: Buffer.from(secret.encrypted_dek, "hex"),
      keyVersion: secret.key_version,
    }, id);
  } catch { return err(500, "Could not decrypt token"); }

  let result;
  try { result = await runCommand({ ...body, token, host: proxy.host }); }
  catch (error) {
    console.error("command proxy error:", error?.message || error);
    return err(500, "Command could not be started");
  }
  try {
    await sql`INSERT INTO request_logs (proxy_id, method, path, status)
      VALUES (${id}, 'COMMAND', ${body.command}, ${result.exit_code === 0 ? 200 : 400})`;
    await sql`UPDATE proxy_keys SET last_used_at = now() WHERE proxy_id = ${id} AND revoked_at IS NULL`;
  } catch {}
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
  if (req.method !== "POST") return err(405, "Use POST to submit a command", { allow: "POST" });
  try { return await run(req, ctx); }
  catch (error) {
    console.error("proxy command error:", error?.message || error);
    return err(503, "Service temporarily unavailable", { "retry-after": "10" });
  }
}
export { handle as POST };

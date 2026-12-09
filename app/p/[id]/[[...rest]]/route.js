import { sql } from "@/lib/db";
import { openToken } from "@/lib/crypto";
import { hashProxyKey, safeEqualHex } from "@/lib/proxykey";
import { runGhCommand } from "@/lib/github-command";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY = 512 * 1024;
const RATE_LIMIT = 120;

function err(status, message, extra = {}) {
  return Response.json({ error: message }, { status, headers: extra });
}

async function log(proxyId, path, status) {
  try {
    await sql`
      INSERT INTO request_logs (proxy_id, method, path, status)
      VALUES (${proxyId}, 'GH', ${path}, ${status})
    `;
  } catch {
    // Logging must never break command execution.
  }
}

async function run(req, ctx) {
  const { id, rest } = await ctx.params;
  if (Array.isArray(rest) && rest.length > 0) return err(404, "Command requests must target the proxy root.");

  const [proxy] = await sql`
    SELECT id, host, is_active FROM proxies WHERE id = ${id}
  `;
  if (!proxy) return err(404, "Proxy not found");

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
  if (!proxy.is_active) return err(403, "This proxy is switched off by its owner.");

  // This first command runner is deliberately GitHub.com-only.
  if (proxy.host !== "api.github.com") return err(400, "This proxy is not configured for GitHub.com.");

  const [{ count }] = await sql`
    SELECT count(*)::int AS count FROM request_logs
    WHERE proxy_id = ${id} AND created_at > now() - interval '1 minute'
  `;
  if (count >= RATE_LIMIT) return err(429, "Rate limit exceeded", { "retry-after": "60" });

  const contentLength = Number(req.headers.get("content-length") || 0);
  if (contentLength > MAX_BODY) return err(413, "Request too large");
  const reader = req.body?.getReader();
  if (!reader) return err(400, "Request body is required.");
  const chunks = [];
  let totalBytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    totalBytes += value.byteLength;
    if (totalBytes > MAX_BODY) {
      await reader.cancel();
      return err(413, "Request too large");
    }
    chunks.push(Buffer.from(value));
  }
  const bytes = Buffer.concat(chunks, totalBytes);

  let args;
  try {
    args = JSON.parse(bytes.toString("utf8"));
  } catch {
    return err(400, "Request body must be a JSON array of GitHub CLI arguments.");
  }
  if (
    !Array.isArray(args) ||
    args.length < 1 ||
    args.length > 100 ||
    !args.every((arg) => typeof arg === "string" && arg.length >= 1 && arg.length <= 4096 && !arg.includes("\0"))
  ) {
    return err(400, "Invalid GitHub CLI arguments. Supply 1–100 non-empty strings.");
  }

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

  const commandName = args[0].replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 80) || "command";
  try {
    const result = await runGhCommand(args, realToken);
    await log(id, `gh ${commandName}`, result.exit_code === 0 ? 200 : 422);
    try {
      await sql`
        UPDATE proxy_keys SET last_used_at = now()
        WHERE proxy_id = ${id} AND revoked_at IS NULL
      `;
    } catch {}
    return Response.json(result);
  } catch (error) {
    await log(id, `gh ${commandName}`, 400);
    return err(400, error?.message || "Invalid GitHub CLI command.");
  } finally {
    realToken = undefined;
  }
}

export async function POST(req, ctx) {
  try {
    return await run(req, ctx);
  } catch (e) {
    console.error("GitHub command proxy error:", e?.message || e);
    return err(503, "Command service temporarily unavailable", { "retry-after": "10" });
  }
}

export async function GET() {
  return err(405, "This endpoint accepts GitHub command requests only.", { allow: "POST" });
}
export async function PUT() {
  return err(405, "This endpoint accepts GitHub command requests only.", { allow: "POST" });
}
export async function PATCH() {
  return err(405, "This endpoint accepts GitHub command requests only.", { allow: "POST" });
}
export async function DELETE() {
  return err(405, "This endpoint accepts GitHub command requests only.", { allow: "POST" });
}
export async function HEAD() {
  return new Response(null, { status: 405, headers: { allow: "POST" } });
}
export async function OPTIONS() {
  return err(405, "This endpoint accepts GitHub command requests only.", { allow: "POST" });
}

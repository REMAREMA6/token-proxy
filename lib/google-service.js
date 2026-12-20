import { sql } from "@/lib/db";
import { openToken } from "@/lib/crypto";
import { parseGoogleCredential } from "@/lib/google";
import { googleAccessSummary } from "@/lib/google-hosts";

// Reads the Google connection saved in a proxy (made with "Connect Google") and
// returns what it may use. Only the permission list and email leave this
// function; the refresh token itself is never returned.
export async function loadGoogleAccess(proxyId, userId) {
  const [secret] = await sql`SELECT encode(s.ciphertext, 'hex') AS ciphertext,
    encode(s.nonce, 'hex') AS nonce, encode(s.auth_tag, 'hex') AS auth_tag,
    encode(s.encrypted_dek, 'hex') AS encrypted_dek, s.key_version
    FROM secrets s JOIN proxies p ON p.id = s.proxy_id
    WHERE s.proxy_id = ${proxyId} AND p.user_id = ${userId}`;
  if (!secret) return null;
  let raw;
  try {
    raw = openToken({
      ciphertext: Buffer.from(secret.ciphertext, "hex"),
      nonce: Buffer.from(secret.nonce, "hex"),
      authTag: Buffer.from(secret.auth_tag, "hex"),
      encryptedDek: Buffer.from(secret.encrypted_dek, "hex"),
      keyVersion: secret.key_version,
    }, proxyId);
  } catch { return null; }
  const credential = parseGoogleCredential(raw);
  if (!credential) return null;
  return { email: credential.email || "", summary: googleAccessSummary(credential.scope) };
}

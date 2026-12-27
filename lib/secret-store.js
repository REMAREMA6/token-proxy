// One place that reads and writes the encrypted value saved for a proxy.
import { sql } from "@/lib/db";
import { openToken, sealToken, hex } from "@/lib/crypto";

export async function readSecret(proxyId) {
  const [row] = await sql`SELECT encode(ciphertext, 'hex') AS ciphertext, encode(nonce, 'hex') AS nonce,
    encode(auth_tag, 'hex') AS auth_tag, encode(encrypted_dek, 'hex') AS encrypted_dek, key_version
    FROM secrets WHERE proxy_id = ${proxyId}`;
  if (!row) return null;
  return openToken({
    ciphertext: Buffer.from(row.ciphertext, "hex"),
    nonce: Buffer.from(row.nonce, "hex"),
    authTag: Buffer.from(row.auth_tag, "hex"),
    encryptedDek: Buffer.from(row.encrypted_dek, "hex"),
    keyVersion: row.key_version,
  }, proxyId);
}

// Insert or replace in one statement, so a proxy is never left without its token.
export async function writeSecret(proxyId, value) {
  const s = sealToken(value, proxyId);
  await sql`INSERT INTO secrets (proxy_id, ciphertext, nonce, auth_tag, encrypted_dek, key_version)
    VALUES (${proxyId}, ${hex(s.ciphertext)}::bytea, ${hex(s.nonce)}::bytea, ${hex(s.authTag)}::bytea,
      ${hex(s.encryptedDek)}::bytea, ${s.keyVersion})
    ON CONFLICT (proxy_id) DO UPDATE SET ciphertext = EXCLUDED.ciphertext, nonce = EXCLUDED.nonce,
      auth_tag = EXCLUDED.auth_tag, encrypted_dek = EXCLUDED.encrypted_dek, key_version = EXCLUDED.key_version
    RETURNING proxy_id`;
}

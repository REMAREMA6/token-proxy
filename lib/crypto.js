import crypto from "node:crypto";

function masterKey() {
  const k = process.env.MASTER_KEY;
  if (!k) throw new Error("MASTER_KEY is not set");
  const b = Buffer.from(k, "base64");
  if (b.length !== 32) throw new Error("MASTER_KEY must be 32 bytes, base64-encoded");
  return b;
}

function encryptGcm(key, plaintext, aad) {
  const nonce = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", key, nonce);
  c.setAAD(Buffer.from(aad));
  const ct = Buffer.concat([c.update(plaintext), c.final()]);
  return { ct, nonce, tag: c.getAuthTag() };
}

function decryptGcm(key, ct, nonce, tag, aad) {
  const d = crypto.createDecipheriv("aes-256-gcm", key, nonce);
  d.setAAD(Buffer.from(aad));
  d.setAuthTag(tag);
  return Buffer.concat([d.update(ct), d.final()]);
}

// Envelope encryption: token <- data key <- master key. proxyId is AAD.
export function sealToken(token, proxyId) {
  const dek = crypto.randomBytes(32);
  const a = encryptGcm(dek, Buffer.from(token, "utf8"), "token:" + proxyId);
  const w = encryptGcm(masterKey(), dek, "dek:" + proxyId);
  return {
    ciphertext: a.ct,
    nonce: a.nonce,
    authTag: a.tag,
    encryptedDek: Buffer.concat([w.nonce, w.tag, w.ct]),
    keyVersion: 1,
  };
}

export function openToken(row, proxyId) {
  const dekBuf = Buffer.from(row.encryptedDek);
  const wNonce = dekBuf.subarray(0, 12);
  const wTag = dekBuf.subarray(12, 28);
  const wCt = dekBuf.subarray(28);
  const dek = decryptGcm(masterKey(), wCt, wNonce, wTag, "dek:" + proxyId);
  return decryptGcm(
    dek,
    Buffer.from(row.ciphertext),
    Buffer.from(row.nonce),
    Buffer.from(row.authTag),
    "token:" + proxyId
  ).toString("utf8");
}

export function hex(buf) {
  return "\\x" + Buffer.from(buf).toString("hex");
}

// User-owned AI credentials bind ciphertext to a dedicated AAD namespace and account id.
export function sealUserSecret(value, userId) {
 const dek=crypto.randomBytes(32), aad="user-ai-provider:"+userId;
 const encrypted=encryptGcm(dek,Buffer.from(value,"utf8"),aad);
 const wrapped=encryptGcm(masterKey(),dek,"user-ai-provider-dek:"+userId);
 return {ciphertext:encrypted.ct,nonce:encrypted.nonce,authTag:encrypted.tag,encryptedDek:Buffer.concat([wrapped.nonce,wrapped.tag,wrapped.ct]),keyVersion:1};
}
export function openUserSecret(row,userId) {
 const packed=Buffer.from(row.encryptedDek); if(packed.length<29) throw new Error("Invalid encrypted provider key.");
 const dek=decryptGcm(masterKey(),packed.subarray(28),packed.subarray(0,12),packed.subarray(12,28),"user-ai-provider-dek:"+userId);
 return decryptGcm(dek,Buffer.from(row.ciphertext),Buffer.from(row.nonce),Buffer.from(row.authTag),"user-ai-provider:"+userId).toString("utf8");
}

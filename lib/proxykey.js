import crypto from "node:crypto";

export function generateProxyKey() {
  return "px_live_" + crypto.randomBytes(32).toString("base64url");
}

export function hashProxyKey(key) {
  return crypto.createHash("sha256").update(key).digest();
}

export function keyPrefix(key) {
  return key.slice(0, 12);
}

export function safeEqualHex(hexA, hexB) {
  const a = Buffer.from(hexA, "hex");
  const b = Buffer.from(hexB, "hex");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

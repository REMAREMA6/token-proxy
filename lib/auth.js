import crypto from "node:crypto";
import { cookies } from "next/headers";

const COOKIE = "tp_session";
const MAX_AGE = 60 * 60 * 24 * 30;

function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s) throw new Error("SESSION_SECRET is not set");
  return s;
}

function sign(v) {
  return crypto.createHmac("sha256", secret()).update(v).digest("base64url");
}

export function makeSession(userId) {
  const exp = Date.now() + MAX_AGE * 1000;
  const v = `${userId}.${exp}`;
  return `${v}.${sign(v)}`;
}

export function readSession(token) {
  if (!token) return null;
  const lastDot = token.lastIndexOf(".");
  if (lastDot < 0) return null;
  const v = token.slice(0, lastDot);
  const sig = token.slice(lastDot + 1);
  const exp = Number(v.slice(v.lastIndexOf(".") + 1));
  if (!Number.isFinite(exp) || Date.now() > exp) return null;
  const expected = sign(v);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return null;
  if (!crypto.timingSafeEqual(a, b)) return null;
  return v.slice(0, v.lastIndexOf("."));
}

export async function currentUserId() {
  const c = await cookies();
  return readSession(c.get(COOKIE)?.value);
}

export async function setSessionCookie(userId) {
  const c = await cookies();
  c.set(COOKIE, makeSession(userId), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE,
  });
}

export async function clearSessionCookie() {
  const c = await cookies();
  c.set(COOKIE, "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 0 });
}

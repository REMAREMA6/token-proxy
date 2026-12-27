import crypto from "node:crypto";
import { publicOrigin } from "@/lib/origin";
import { GOOGLE_ALL_SCOPES, isCustomScope } from "@/lib/google-scopes";

// Google "Connect" support. A connected Google account is stored like any other
// token (encrypted in `secrets`), but the stored value is a small JSON document
// holding the long-lived refresh token. The forwarder swaps it for a fresh
// one-hour access token on every request, so agents never see either token.

const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo";
const BASE_SCOPES = ["openid", "email"];
const STATE_MAX_AGE_MS = 10 * 60 * 1000;
const ALLOWED = new Set(GOOGLE_ALL_SCOPES);

export class GoogleAuthError extends Error {}

// The client saved in the app wins; the environment variables remain as a fallback.
export function googleClient(saved = null) {
  if (saved) return saved;
  const id = process.env.GOOGLE_CLIENT_ID;
  const secret = process.env.GOOGLE_CLIENT_SECRET;
  if (!id || !secret || id === "REPLACE_ME" || secret === "REPLACE_ME") return null;
  return { id, secret };
}

export function googleRedirectUri(req) {
  return process.env.GOOGLE_REDIRECT_URI || publicOrigin(req) + "/auth/google/callback";
}

// Listed scopes pass as they are. A scope typed in by hand passes if it looks like
// a Google scope address; Google itself rejects names that do not exist.
export function cleanScopes(list) {
  const clean = (list || []).map((s) => String(s).trim()).filter((s) => ALLOWED.has(s) || isCustomScope(s));
  return [...new Set(clean)];
}

function stateKey() {
  const s = process.env.SESSION_SECRET;
  if (!s) throw new Error("SESSION_SECRET is not set");
  return s;
}
function sign(value) {
  return crypto.createHmac("sha256", stateKey()).update("google-state:" + value).digest("base64url");
}

// The state only proves the sign-in began here; it carries no scopes so the Google address stays short.
export function makeState(uid) {
  const payload = Buffer.from(JSON.stringify({ uid, exp: Date.now() + STATE_MAX_AGE_MS, n: crypto.randomBytes(8).toString("hex") })).toString("base64url");
  return payload + "." + sign(payload);
}

export function readState(state) {
  if (!state || typeof state !== "string") return null;
  const dot = state.lastIndexOf(".");
  if (dot < 0) return null;
  const payload = state.slice(0, dot);
  const a = Buffer.from(state.slice(dot + 1));
  const b = Buffer.from(sign(payload));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!data || typeof data.uid !== "string" || Date.now() > Number(data.exp)) return null;
    return data;
  } catch { return null; }
}

export function buildAuthUrl(req, uid, scopes, saved = null) {
  const client = googleClient(saved);
  if (!client) throw new GoogleAuthError("Google is not set up on this server yet.");
  const url = new URL(AUTH_URL);
  url.searchParams.set("client_id", client.id);
  url.searchParams.set("redirect_uri", googleRedirectUri(req));
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", [...BASE_SCOPES, ...scopes].join(" "));
  // offline + consent makes Google return a refresh token every time.
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent select_account");
  url.searchParams.set("state", makeState(uid));
  return url.toString();
}

async function postToken(params) {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params),
    signal: AbortSignal.timeout(15000),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const reason = json.error_description || json.error || "Google rejected the request";
    throw new GoogleAuthError(reason + (json.error === "invalid_grant" ? " (the connection was revoked or expired; press Connect again)" : ""));
  }
  return json;
}

export async function exchangeCode(req, code, saved = null) {
  const client = googleClient(saved);
  if (!client) throw new GoogleAuthError("Google is not set up on this server yet.");
  return postToken({
    code,
    client_id: client.id,
    client_secret: client.secret,
    redirect_uri: googleRedirectUri(req),
    grant_type: "authorization_code",
  });
}

export async function fetchGoogleEmail(accessToken) {
  const res = await fetch(USERINFO_URL, { headers: { authorization: "Bearer " + accessToken }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) return "";
  const json = await res.json().catch(() => ({}));
  return typeof json.email === "string" ? json.email : "";
}

// The stored secret for a connected Google account.
export function makeGoogleCredential({ refreshToken, email, scope }) {
  return JSON.stringify({ tp_oauth: "google", refresh_token: refreshToken, email: email || "", scope: scope || "" });
}

export function parseGoogleCredential(raw) {
  if (typeof raw !== "string" || raw[0] !== "{") return null;
  try {
    const json = JSON.parse(raw);
    return json && json.tp_oauth === "google" && typeof json.refresh_token === "string" && json.refresh_token ? json : null;
  } catch { return null; }
}

// One-hour access tokens are cached in memory, keyed by the refresh token's hash.
const cache = new Map();
export async function googleAccessToken(credential, saved = null) {
  const key = crypto.createHash("sha256").update(credential.refresh_token).digest("hex");
  const hit = cache.get(key);
  if (hit && hit.expires - 60_000 > Date.now()) return hit.token;
  const client = googleClient(saved);
  if (!client) throw new GoogleAuthError("Google is not set up on this server yet.");
  const json = await postToken({
    client_id: client.id,
    client_secret: client.secret,
    refresh_token: credential.refresh_token,
    grant_type: "refresh_token",
  });
  if (!json.access_token) throw new GoogleAuthError("Google did not return an access token.");
  cache.set(key, { token: json.access_token, expires: Date.now() + Math.max(60, Number(json.expires_in) || 3600) * 1000 });
  return json.access_token;
}

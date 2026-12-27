// "Connect" (OAuth) for GitHub, Cloudflare, Vercel and Kilo. A connected account is
// stored like any token: encrypted in `secrets`, as a small JSON document. The
// short-lived access token is renewed when a request needs it. Agents see neither.
import crypto from "node:crypto";
import { sql } from "@/lib/db";
import { publicOrigin } from "@/lib/origin";
import { sealUserSecret, openUserSecret, hex } from "@/lib/crypto";
import { readSecret, writeSecret } from "@/lib/secret-store";
import { OAUTH_PROVIDERS } from "@/lib/oauth-providers";
import { googleAccessToken, parseGoogleCredential, GoogleAuthError } from "@/lib/google";

export class OAuthError extends Error {}

const STATE_MAX_AGE_MS = 10 * 60 * 1000;
const LOCK_SECONDS = 30;

// CI only: send provider calls to a local mock. Ignored in any other environment.
function endpoint(url) {
  const mock = process.env.CI === "true" && process.env.TEST_OAUTH_ORIGIN;
  if (!mock) return url;
  const u = new URL(url);
  return mock + u.pathname + u.search;
}

export function redirectUri(req, provider) {
  return publicOrigin(req) + "/auth/" + provider + "/callback";
}

// ---- the owner's own OAuth app (client id and secret), saved in the database ----
const clientScope = (uid, provider) => uid + ":oauth:" + provider;

export async function loadClient(uid, provider) {
  const [row] = await sql`SELECT client_id, extra, encode(ciphertext, 'hex') AS ciphertext,
    encode(nonce, 'hex') AS nonce, encode(auth_tag, 'hex') AS auth_tag,
    encode(encrypted_dek, 'hex') AS encrypted_dek, key_version
    FROM user_oauth_clients WHERE user_id = ${uid} AND provider = ${provider}`;
  if (!row) return null;
  const secret = openUserSecret({
    ciphertext: Buffer.from(row.ciphertext, "hex"), nonce: Buffer.from(row.nonce, "hex"),
    authTag: Buffer.from(row.auth_tag, "hex"), encryptedDek: Buffer.from(row.encrypted_dek, "hex"),
    keyVersion: row.key_version,
  }, clientScope(uid, provider));
  return { id: row.client_id, secret, extra: row.extra || "" };
}

export async function saveClient(uid, provider, { id, secret, extra }) {
  const s = sealUserSecret(secret, clientScope(uid, provider));
  await sql`INSERT INTO user_oauth_clients (user_id, provider, client_id, extra, ciphertext, nonce, auth_tag, encrypted_dek, key_version)
    VALUES (${uid}, ${provider}, ${id}, ${extra || null}, ${hex(s.ciphertext)}::bytea, ${hex(s.nonce)}::bytea,
      ${hex(s.authTag)}::bytea, ${hex(s.encryptedDek)}::bytea, ${s.keyVersion})
    ON CONFLICT (user_id, provider) DO UPDATE SET client_id = EXCLUDED.client_id, extra = EXCLUDED.extra,
      ciphertext = EXCLUDED.ciphertext, nonce = EXCLUDED.nonce, auth_tag = EXCLUDED.auth_tag,
      encrypted_dek = EXCLUDED.encrypted_dek, key_version = EXCLUDED.key_version, updated_at = now()
    RETURNING provider`;
}

export async function deleteClient(uid, provider) {
  await sql`DELETE FROM user_oauth_clients WHERE user_id = ${uid} AND provider = ${provider} RETURNING provider`;
}

// Google settings come from the database first, then from the old environment variables.
export async function googleClientFor(uid) {
  const saved = await loadClient(uid, "google");
  return saved ? { id: saved.id, secret: saved.secret } : null;
}

// ---- sign-in state: signed, short-lived, tied to the signed-in user ----
function sign(value) {
  const s = process.env.SESSION_SECRET;
  if (!s) throw new Error("SESSION_SECRET is not set");
  return crypto.createHmac("sha256", s).update("oauth-state:" + value).digest("base64url");
}
export function makeState(data) {
  const payload = Buffer.from(JSON.stringify({ ...data, exp: Date.now() + STATE_MAX_AGE_MS, n: crypto.randomBytes(16).toString("base64url") })).toString("base64url");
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
    return data && typeof data.uid === "string" && Date.now() <= Number(data.exp) ? data : null;
  } catch { return null; }
}
// PKCE verifier is derived from the signed state, so nothing has to be stored.
const verifierFor = (state) => sign("pkce:" + state);
const challengeFor = (state) => crypto.createHash("sha256").update(verifierFor(state)).digest("base64url");

async function requireClient(uid, provider) {
  if (!OAUTH_PROVIDERS[provider].needsClient) return null;
  const client = await loadClient(uid, provider);
  if (!client) throw new OAuthError("Add your " + OAUTH_PROVIDERS[provider].label + " app details first (Connections page).");
  return client;
}

export async function authorizeUrl(req, uid, provider, proxyId = null) {
  const client = await requireClient(uid, provider);
  const state = makeState({ uid, provider, proxyId });
  if (provider === "vercel") {
    const url = new URL("https://vercel.com/integrations/" + encodeURIComponent(client.extra) + "/new");
    url.searchParams.set("state", state);
    return url.toString();
  }
  const redirect = redirectUri(req, provider);
  if (provider === "github") {
    const url = new URL("https://github.com/login/oauth/authorize");
    url.search = new URLSearchParams({ client_id: client.id, redirect_uri: redirect, state }).toString();
    return url.toString();
  }
  if (provider === "cloudflare") {
    const scope = [...new Set([...client.extra.split(/[\s,]+/).filter(Boolean), "offline_access"])].join(" ");
    const url = new URL("https://dash.cloudflare.com/oauth2/auth");
    url.search = new URLSearchParams({ response_type: "code", client_id: client.id, redirect_uri: redirect, scope, state,
      code_challenge: challengeFor(state), code_challenge_method: "S256" }).toString();
    return url.toString();
  }
  const url = new URL("https://uts.kiloapps.io/authorize");
  url.search = new URLSearchParams({ response_type: "code", client_id: kiloClientId(req), redirect_uri: redirect,
    scope: "kilo-gateway:inference", resource: "https://ai-gateway.kilo.ai", state,
    code_challenge: challengeFor(state), code_challenge_method: "S256" }).toString();
  return url.toString();
}

// Kilo reads the app's details from this address; there is no secret to register.
export const kiloClientId = (req) => publicOrigin(req) + "/oauth/kilo-client.json";

const TOKEN_URLS = {
  github: "https://github.com/login/oauth/access_token",
  cloudflare: "https://dash.cloudflare.com/oauth2/token",
  kilo: "https://uts.kiloapps.io/token",
  vercel: "https://api.vercel.com/v2/oauth/access_token",
};

async function postToken(provider, params) {
  const res = await fetch(endpoint(TOKEN_URLS[provider]), {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: new URLSearchParams(params),
    signal: AbortSignal.timeout(15000),
  });
  const json = await res.json().catch(() => ({}));
  // GitHub answers 200 with an "error" field.
  if (!res.ok || json.error) {
    const code = typeof json.error === "string" ? json.error : json.error?.code;
    const reason = json.error_description || json.error?.message || code || ("HTTP " + res.status);
    const gone = code === "invalid_grant" || code === "bad_refresh_token";
    throw new OAuthError(OAUTH_PROVIDERS[provider].label + ": " + reason + (gone ? " (open the proxy and press Reconnect)" : ""));
  }
  return json;
}

const expiry = (json, fallback) => Date.now() + (Number(json.expires_in) || fallback) * 1000;

// Swap the code from the callback for the value that gets stored.
export async function exchangeCode(req, uid, provider, code, state) {
  const client = await requireClient(uid, provider);
  const redirect = redirectUri(req, provider);
  if (provider === "vercel") {
    const json = await postToken(provider, { client_id: client.id, client_secret: client.secret, code, redirect_uri: redirect });
    if (!json.installation_id) throw new OAuthError("Vercel did not return an installation id.");
    return { tp_oauth: provider, installation_id: json.installation_id, team_id: json.team_id || null };
  }
  const params = { grant_type: "authorization_code", code, redirect_uri: redirect };
  if (provider === "kilo") Object.assign(params, { client_id: kiloClientId(req), code_verifier: verifierFor(state) });
  else Object.assign(params, { client_id: client.id, client_secret: client.secret });
  if (provider === "cloudflare") params.code_verifier = verifierFor(state);
  const json = await postToken(provider, params);
  if (!json.access_token) throw new OAuthError(OAUTH_PROVIDERS[provider].label + " did not return an access token.");
  if (!json.refresh_token && provider !== "github") throw new OAuthError(OAUTH_PROVIDERS[provider].label + " did not return a long-lived token. Turn on the Refresh Token grant for your app.");
  return {
    tp_oauth: provider, access_token: json.access_token, refresh_token: json.refresh_token || null,
    // A GitHub app with token expiry turned off returns no expiry and no refresh token.
    expires_at: json.refresh_token ? expiry(json, 3600) : null,
    client_id: provider === "kilo" ? kiloClientId(req) : undefined,
  };
}

export function parseOAuthCredential(raw) {
  if (typeof raw !== "string" || raw[0] !== "{") return null;
  try {
    const json = JSON.parse(raw);
    return json && Object.hasOwn(OAUTH_PROVIDERS, json.tp_oauth) ? json : null;
  } catch { return null; }
}

const fresh = (credential) => credential.access_token && (credential.expires_at === null || credential.expires_at - 60_000 > Date.now());

async function renew(uid, credential) {
  const provider = credential.tp_oauth;
  if (provider === "vercel") {
    const client = await requireClient(uid, provider);
    const json = await postToken(provider, { grant_type: "client_credentials", installation_id: credential.installation_id, client_id: client.id, client_secret: client.secret });
    return { ...credential, access_token: json.access_token, expires_at: expiry(json, 3600) };
  }
  if (!credential.refresh_token) throw new OAuthError("This connection has no refresh token. Press Reconnect.");
  const params = { grant_type: "refresh_token", refresh_token: credential.refresh_token };
  if (provider === "kilo") params.client_id = credential.client_id;
  else {
    const client = await requireClient(uid, provider);
    Object.assign(params, { client_id: client.id, client_secret: client.secret });
  }
  const json = await postToken(provider, params);
  return { ...credential, access_token: json.access_token, refresh_token: json.refresh_token || credential.refresh_token, expires_at: expiry(json, 3600) };
}

// Refresh tokens are single use. A lock in the shared database makes sure only one
// request, on only one host, renews a connection at a time.
async function renewLocked(proxyId, uid) {
  for (let attempt = 0; attempt < 40; attempt++) {
    const [lock] = await sql`UPDATE secrets SET refresh_lock_until = now() + make_interval(secs => ${LOCK_SECONDS})
      WHERE proxy_id = ${proxyId} AND (refresh_lock_until IS NULL OR refresh_lock_until < now())
      RETURNING proxy_id`;
    const credential = parseOAuthCredential(await readSecret(proxyId));
    if (!credential) throw new OAuthError("This connection was removed.");
    if (lock) {
      try {
        if (fresh(credential)) return credential.access_token;
        const next = await renew(uid, credential);
        await writeSecret(proxyId, JSON.stringify(next));
        return next.access_token;
      } finally {
        await sql`UPDATE secrets SET refresh_lock_until = NULL WHERE proxy_id = ${proxyId} RETURNING proxy_id`;
      }
    }
    if (fresh(credential)) return credential.access_token;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new OAuthError("The connection is busy being renewed. Try again.");
}

// What a request should send upstream for this proxy: the saved token itself,
// or a fresh access token for a connected account. Returns null if nothing is saved.
export async function upstreamToken(proxyId) {
  const raw = await readSecret(proxyId);
  if (raw === null) return null;
  const google = parseGoogleCredential(raw);
  const credential = google ? null : parseOAuthCredential(raw);
  if (!google && !credential) return { token: raw, kind: "token" };
  if (credential && fresh(credential)) return { token: credential.access_token, kind: credential.tp_oauth, teamId: credential.team_id || null };
  const [owner] = await sql`SELECT user_id FROM proxies WHERE id = ${proxyId}`;
  if (google) {
    try { return { token: await googleAccessToken(google, await googleClientFor(owner.user_id)), kind: "google" }; }
    catch (error) {
      if (error instanceof GoogleAuthError) throw new OAuthError("Google connection problem: " + error.message);
      throw error;
    }
  }
  return { token: await renewLocked(proxyId, owner.user_id), kind: credential.tp_oauth, teamId: credential.team_id || null };
}

export async function connectionKind(proxyId) {
  try {
    const raw = await readSecret(proxyId);
    if (raw === null) return null;
    if (parseGoogleCredential(raw)) return "google";
    return parseOAuthCredential(raw)?.tp_oauth || "token";
  } catch { return null; }
}

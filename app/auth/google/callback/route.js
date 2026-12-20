import { sql } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { publicOrigin } from "@/lib/origin";
import { sealToken, hex } from "@/lib/crypto";
import { exchangeCode, fetchGoogleEmail, makeGoogleCredential, readState, GoogleAuthError } from "@/lib/google";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req) {
  const origin = publicOrigin(req);
  const back = (query) => Response.redirect(origin + "/connect/google?" + query, 302);
  const fail = (message) => back("error=" + encodeURIComponent(message));

  const uid = await currentUser();
  if (!uid) return Response.redirect(origin + "/api/logout?next=/login", 302);

  const params = new URL(req.url).searchParams;
  if (params.get("error")) return fail("Google did not allow the connection (" + params.get("error") + ").");
  const state = readState(params.get("state"));
  if (!state || state.uid !== uid) return fail("The sign-in link expired or does not belong to this session. Try again.");
  const code = params.get("code");
  if (!code) return fail("Google did not send a sign-in code. Try again.");

  try {
    const tokens = await exchangeCode(req, code);
    if (!tokens.refresh_token) {
      return fail("Google did not return a long-lived token. Remove token-proxy at myaccount.google.com/permissions, then connect again.");
    }
    const email = await fetchGoogleEmail(tokens.access_token).catch(() => "");
    const value = makeGoogleCredential({ refreshToken: tokens.refresh_token, email, scope: tokens.scope });
    const name = ("Google - " + (email || "account")).slice(0, 100);

    // Connecting the same Google account again replaces its stored token.
    const [existing] = await sql`SELECT id FROM proxies WHERE user_id = ${uid} AND name = ${name} LIMIT 1`;
    let proxyId = existing?.id;
    if (!proxyId) {
      const [created] = await sql`INSERT INTO proxies (user_id, name) VALUES (${uid}, ${name}) RETURNING id`;
      proxyId = created.id;
    }
    const sealed = sealToken(value, proxyId);
    await sql`DELETE FROM secrets WHERE proxy_id = ${proxyId}`;
    await sql`
      INSERT INTO secrets (proxy_id, ciphertext, nonce, auth_tag, encrypted_dek, key_version)
      VALUES (
        ${proxyId},
        ${hex(sealed.ciphertext)}::bytea,
        ${hex(sealed.nonce)}::bytea,
        ${hex(sealed.authTag)}::bytea,
        ${hex(sealed.encryptedDek)}::bytea,
        ${sealed.keyVersion}
      )
    `;
    return back("connected=" + encodeURIComponent(email || "your Google account") + "&proxy=" + encodeURIComponent(name));
  } catch (error) {
    if (error instanceof GoogleAuthError) return fail(error.message);
    console.error("google connect callback error:", error?.message || error);
    return fail("Could not finish the Google connection.");
  }
}

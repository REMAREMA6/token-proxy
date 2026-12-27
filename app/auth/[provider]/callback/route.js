import { currentUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { publicOrigin } from "@/lib/origin";
import { exchangeCode, readState, OAuthError } from "@/lib/oauth";
import { OAUTH_PROVIDERS } from "@/lib/oauth-providers";
import { writeSecret } from "@/lib/secret-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Name a new connection after the account where we can, otherwise number it.
async function proxyFor(uid, provider, credential) {
  const label = OAUTH_PROVIDERS[provider].label;
  if (provider === "github") {
    const api = process.env.CI === "true" && process.env.TEST_OAUTH_ORIGIN ? process.env.TEST_OAUTH_ORIGIN : "https://api.github.com";
    const user = await fetch(api + "/user", { headers: { authorization: "Bearer " + credential.access_token, "user-agent": "token-proxy" }, signal: AbortSignal.timeout(15000) })
      .then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (user?.login) {
      // Connecting the same GitHub account again replaces its stored token.
      const name = ("GitHub - " + user.login).slice(0, 100);
      const [existing] = await sql`SELECT id FROM proxies WHERE user_id = ${uid} AND name = ${name} LIMIT 1`;
      if (existing) return { id: existing.id, name };
      return create(uid, name);
    }
  }
  const taken = new Set((await sql`SELECT name FROM proxies WHERE user_id = ${uid}`).map((r) => r.name));
  let name = label + " account";
  for (let n = 2; taken.has(name); n++) name = label + " account " + n;
  return create(uid, name);
}
async function create(uid, name) {
  const [row] = await sql`INSERT INTO proxies (user_id, name) VALUES (${uid}, ${name}) RETURNING id`;
  return { id: row.id, name };
}

export async function GET(req, ctx) {
  const origin = publicOrigin(req);
  const { provider } = await ctx.params;
  const back = (query) => Response.redirect(origin + "/connections?" + query, 302);
  const fail = (message) => back("error=" + encodeURIComponent(message));

  const uid = await currentUser();
  if (!uid) return Response.redirect(origin + "/api/logout?next=/login", 302);
  if (!Object.hasOwn(OAUTH_PROVIDERS, provider)) return fail("Unknown service.");
  const label = OAUTH_PROVIDERS[provider].label;

  const params = new URL(req.url).searchParams;
  if (params.get("error")) return fail(label + " did not allow the connection (" + params.get("error") + ").");
  const raw = params.get("state");
  const state = readState(raw);
  if (!state || state.uid !== uid || state.provider !== provider) return fail("The sign-in link expired or does not belong to this session. Press Connect again.");
  const code = params.get("code");
  if (!code) return fail(label + " did not send a sign-in code. Press Connect again.");

  try {
    const credential = await exchangeCode(req, uid, provider, code, raw);
    let proxy;
    if (state.proxyId) {
      const [row] = await sql`SELECT id, name FROM proxies WHERE id = ${state.proxyId} AND user_id = ${uid}`;
      if (!row) return fail("That proxy no longer exists.");
      proxy = row;
    } else proxy = await proxyFor(uid, provider, credential);
    await writeSecret(proxy.id, JSON.stringify(credential));
    return back("connected=" + encodeURIComponent(proxy.name) + "&proxy=" + proxy.id);
  } catch (error) {
    if (error instanceof OAuthError) return fail(error.message);
    console.error("oauth callback error:", error?.message || error);
    return fail("Could not finish the " + label + " connection. Press Connect again.");
  }
}

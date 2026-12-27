import { currentUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { publicOrigin } from "@/lib/origin";
import { authorizeUrl, connectionKind, OAuthError } from "@/lib/oauth";
import { OAUTH_PROVIDERS } from "@/lib/oauth-providers";
import { isUuid } from "@/lib/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req, ctx) {
  const origin = publicOrigin(req);
  const uid = await currentUser();
  if (!uid) return Response.redirect(origin + "/api/logout?next=/login", 302);
  const { provider } = await ctx.params;
  const back = (message) => Response.redirect(origin + "/connections?error=" + encodeURIComponent(message), 302);
  if (!Object.hasOwn(OAUTH_PROVIDERS, provider)) return back("Unknown service.");

  // Reconnect: the account is saved back into this proxy, so its services and keys stay.
  const proxyId = new URL(req.url).searchParams.get("proxy");
  if (proxyId) {
    if (!isUuid(proxyId)) return back("That proxy was not found.");
    const [proxy] = await sql`SELECT id FROM proxies WHERE id = ${proxyId} AND user_id = ${uid}`;
    if (!proxy || (await connectionKind(proxyId)) !== provider) return back("That proxy is not a " + OAUTH_PROVIDERS[provider].label + " connection.");
  }
  try { return Response.redirect(await authorizeUrl(req, uid, provider, proxyId), 302); }
  catch (error) {
    if (error instanceof OAuthError) return back(error.message);
    console.error("oauth start error:", error?.message || error);
    return back("Could not start the connection.");
  }
}

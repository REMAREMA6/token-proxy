import { currentUser } from "@/lib/auth";
import { publicOrigin } from "@/lib/origin";
import { buildAuthUrl, cleanScopes, googleClient, GoogleAuthError } from "@/lib/google";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req) {
  const origin = publicOrigin(req);
  const uid = await currentUser();
  if (!uid) return Response.redirect(origin + "/api/logout?next=/login", 302);
  const back = (message) => Response.redirect(origin + "/connect/google?error=" + encodeURIComponent(message), 302);

  if (!googleClient()) return back("Google is not set up on this server yet.");
  const scopes = cleanScopes(String(new URL(req.url).searchParams.get("scopes") || "").split(","));
  if (!scopes.length) return back("Tick at least one permission.");
  try {
    return Response.redirect(buildAuthUrl(req, uid, scopes), 302);
  } catch (error) {
    if (error instanceof GoogleAuthError) return back(error.message);
    console.error("google connect start error:", error?.message || error);
    return back("Could not start the Google connection.");
  }
}

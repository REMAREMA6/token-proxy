import { currentUser } from "@/lib/auth";
import { publicOrigin } from "@/lib/origin";
import { googleClientFor } from "@/lib/oauth";
import { buildAuthUrl, cleanScopes, googleClient, GoogleAuthError } from "@/lib/google";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The Connect button posts the chosen permissions (a POST has no length limit that
// a long list could hit). GET with ?scopes=a,b still works for short lists.
async function start(req, rawScopes) {
  const origin = publicOrigin(req);
  const uid = await currentUser();
  if (!uid) return Response.redirect(origin + "/api/logout?next=/login", 302);
  const back = (message) => Response.redirect(origin + "/connect/google?error=" + encodeURIComponent(message), 302);

  const client = await googleClientFor(uid);
  if (!googleClient(client)) return back("Add your Google client ID and secret on the Connections page first.");
  const scopes = cleanScopes(String(rawScopes || "").split(/[\s,]+/));
  if (!scopes.length) return back("Tick at least one permission.");
  try {
    return Response.redirect(buildAuthUrl(req, uid, scopes, client), 302);
  } catch (error) {
    if (error instanceof GoogleAuthError) return back(error.message);
    console.error("google connect start error:", error?.message || error);
    return back("Could not start the Google connection.");
  }
}

export async function GET(req) {
  return start(req, new URL(req.url).searchParams.get("scopes"));
}

export async function POST(req) {
  let scopes = "";
  try {
    const form = await req.formData();
    scopes = String(form.get("scopes") || "");
  } catch {
    scopes = "";
  }
  // 303 so the browser follows the redirect with a GET.
  const res = await start(req, scopes);
  return res.status === 302 ? new Response(null, { status: 303, headers: { location: res.headers.get("location") } }) : res;
}

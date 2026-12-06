import { clearSessionCookie } from "@/lib/auth";
import { publicOrigin } from "@/lib/origin";

export const runtime = "nodejs";

export async function POST() {
  await clearSessionCookie();
  return Response.json({ ok: true });
}

// Used when a session points at a user that no longer exists: clear the cookie and
// send the browser to the login page instead of leaving it looking signed in.
export async function GET(req) {
  await clearSessionCookie();
  const next = new URL(req.url).searchParams.get("next") || "/login";
  const dest = next.startsWith("/") ? next : "/login";
  return Response.redirect(new URL(dest, publicOrigin(req)), 303);
}

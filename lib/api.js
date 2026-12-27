import { currentUser, clearSessionCookie } from "@/lib/auth";

export const sessionExpired = () => Response.json({ error: "Session expired. Please log in again." }, { status: 401 });

export async function requireUser() {
  const uid = await currentUser();
  if (!uid) await clearSessionCookie();
  return uid;
}
export const isUuid = (v) => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

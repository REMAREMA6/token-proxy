import { currentUser, clearSessionCookie } from "@/lib/auth";
import { sql } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const noStore = { "Cache-Control": "no-store" };

export async function GET() {
  const userId = await currentUser();
  if (!userId) {
    await clearSessionCookie();
    return Response.json({ error: "Session expired. Please log in again." }, { status: 401, headers: noStore });
  }
  const chats = await sql`SELECT id, title, updated_at FROM helper_chats WHERE user_id=${userId} ORDER BY updated_at DESC LIMIT 50`;
  return Response.json({ chats }, { headers: noStore });
}

import { currentUser, clearSessionCookie } from "@/lib/auth";
import { sql } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const noStore = { "Cache-Control": "no-store" };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function owner() {
  const id = await currentUser();
  if (!id) await clearSessionCookie();
  return id;
}

export async function GET(_req, ctx) {
  const userId = await owner();
  if (!userId) return Response.json({ error: "Session expired. Please log in again." }, { status: 401, headers: noStore });
  const { id } = await ctx.params;
  if (!uuid.test(id)) return Response.json({ error: "Chat not found." }, { status: 404, headers: noStore });
  const [chat] = await sql`SELECT id, title FROM helper_chats WHERE id=${id} AND user_id=${userId}`;
  if (!chat) return Response.json({ error: "Chat not found." }, { status: 404, headers: noStore });
  const messages = await sql`SELECT role, content FROM helper_messages WHERE chat_id=${id} ORDER BY id`;
  return Response.json({ chat, messages }, { headers: noStore });
}

export async function DELETE(_req, ctx) {
  const userId = await owner();
  if (!userId) return Response.json({ error: "Session expired. Please log in again." }, { status: 401, headers: noStore });
  const { id } = await ctx.params;
  if (!uuid.test(id)) return Response.json({ error: "Chat not found." }, { status: 404, headers: noStore });
  const rows = await sql`DELETE FROM helper_chats WHERE id=${id} AND user_id=${userId} RETURNING id`;
  if (!rows.length) return Response.json({ error: "Chat not found." }, { status: 404, headers: noStore });
  return Response.json({ ok: true }, { headers: noStore });
}

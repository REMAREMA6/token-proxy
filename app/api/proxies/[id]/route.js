import { sql } from "@/lib/db";
import { currentUserId } from "@/lib/auth";

export const runtime = "nodejs";

export async function PATCH(req, ctx) {
  const uid = await currentUserId();
  if (!uid) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await ctx.params;

  let body;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Bad JSON" }, { status: 400 });
  }
  const active = Boolean(body.is_active);

  const rows = await sql`
    UPDATE proxies SET is_active = ${active}
    WHERE id = ${id} AND user_id = ${uid}
    RETURNING id, is_active
  `;
  if (!rows.length) return Response.json({ error: "Not found" }, { status: 404 });
  return Response.json({ ok: true, is_active: rows[0].is_active });
}

export async function DELETE(_req, ctx) {
  const uid = await currentUserId();
  if (!uid) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await ctx.params;

  const rows = await sql`
    DELETE FROM proxies WHERE id = ${id} AND user_id = ${uid} RETURNING id
  `;
  if (!rows.length) return Response.json({ error: "Not found" }, { status: 404 });
  return Response.json({ ok: true });
}

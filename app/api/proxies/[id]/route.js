import { sql } from "@/lib/db";
import { currentUser, clearSessionCookie } from "@/lib/auth";

export const runtime = "nodejs";

async function requireUser() {
  const uid = await currentUser();
  if (!uid) await clearSessionCookie();
  return uid;
}

export async function PATCH(req, ctx) {
  const uid = await requireUser();
  if (!uid) return Response.json({ error: "Session expired. Please log in again." }, { status: 401 });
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
  const uid = await requireUser();
  if (!uid) return Response.json({ error: "Session expired. Please log in again." }, { status: 401 });
  const { id } = await ctx.params;

  const rows = await sql`
    DELETE FROM proxies WHERE id = ${id} AND user_id = ${uid} RETURNING id
  `;
  if (!rows.length) return Response.json({ error: "Not found" }, { status: 404 });
  return Response.json({ ok: true });
}

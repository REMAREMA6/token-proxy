import { requireUser, sessionExpired, isUuid } from "@/lib/api";
import { sql } from "@/lib/db";

export const runtime = "nodejs";

export async function DELETE(_req, ctx) {
  const uid = await requireUser();
  if (!uid) return sessionExpired();
  const { id, keyId } = await ctx.params;
  if (!isUuid(id) || !isUuid(keyId)) return Response.json({ error: "Not found" }, { status: 404 });
  const [owned] = await sql`SELECT id FROM services WHERE id = ${id} AND user_id = ${uid}`;
  if (!owned) return Response.json({ error: "Not found" }, { status: 404 });
  const rows = await sql`UPDATE service_keys SET revoked_at = now() WHERE id = ${keyId} AND service_id = ${id} AND revoked_at IS NULL RETURNING id`;
  if (!rows.length) return Response.json({ error: "That key is already revoked." }, { status: 404 });
  return Response.json({ ok: true });
}

import { requireUser, sessionExpired, isUuid } from "@/lib/api";
import { sql } from "@/lib/db";
import { testService } from "@/lib/test-connection";

export const runtime = "nodejs";

export async function POST(_req, ctx) {
  const uid = await requireUser();
  if (!uid) return sessionExpired();
  const { id } = await ctx.params;
  if (!isUuid(id)) return Response.json({ error: "Not found" }, { status: 404 });
  const [service] = await sql`SELECT s.id, s.proxy_id, s.automation_template, p.is_active,
    COALESCE(array_agg(h.host ORDER BY h.host) FILTER(WHERE h.host IS NOT NULL), ARRAY[]::text[]) AS hosts
    FROM services s JOIN proxies p ON p.id = s.proxy_id LEFT JOIN service_hosts h ON h.service_id = s.id
    WHERE s.id = ${id} AND s.user_id = ${uid} GROUP BY s.id, p.is_active`;
  if (!service) return Response.json({ error: "Not found" }, { status: 404 });
  return Response.json(await testService(service));
}

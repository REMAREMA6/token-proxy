import { sql } from "@/lib/db";
import { currentUser, clearSessionCookie } from "@/lib/auth";
import { generateProxyKey, hashProxyKey, keyPrefix } from "@/lib/proxykey";
import { hex } from "@/lib/crypto";
import { publicOrigin } from "@/lib/origin";
import { buildServiceSkill } from "@/lib/service-skill";

export const runtime = "nodejs";

export async function POST(req, ctx) {
  const uid = await currentUser();
  if (!uid) {
    await clearSessionCookie();
    return Response.json({ error: "Session expired. Please log in again." }, { status: 401 });
  }
  const { id } = await ctx.params;
  const [service] = await sql`
    SELECT s.id, s.name, s.type, s.user_instructions, s.extra_info, p.is_active,
      COALESCE(array_agg(h.host ORDER BY h.host) FILTER (WHERE h.host IS NOT NULL), ARRAY[]::text[]) AS hosts
    FROM services s JOIN proxies p ON p.id=s.proxy_id
    LEFT JOIN service_hosts h ON h.service_id=s.id
    WHERE s.id=${id} AND s.user_id=${uid}
    GROUP BY s.id, p.is_active
  `;
  if (!service || service.type !== "direct") return Response.json({ error: "Not found" }, { status: 404 });
  if (!service.hosts.length) return Response.json({ error: "Add an allowed host before generating access." }, { status: 400 });

  const key = generateProxyKey();
  const [rotated] = await sql`
    WITH revoked AS (
      UPDATE service_keys SET revoked_at=now()
      WHERE service_id=${id} AND revoked_at IS NULL
      RETURNING service_id
    ), inserted AS (
      INSERT INTO service_keys(service_id,key_hash,key_prefix)
      SELECT ${id}, ${hex(hashProxyKey(key))}::bytea, ${keyPrefix(key)}
      RETURNING id
    )
    SELECT id FROM inserted
  `;
  if (!rotated) return Response.json({ error: "Could not generate service access." }, { status: 500 });
  const skill = buildServiceSkill({
    service,
    baseUrl: `${publicOrigin(req)}/s/${service.id}`,
    key,
  });
  return new Response(skill, {
    status: 200,
    headers: {
      "content-type": "text/markdown; charset=utf-8",
      "content-disposition": `attachment; filename="${service.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "service"}-SKILL.md"`,
      "cache-control": "no-store, private",
      "pragma": "no-cache",
    },
  });
}

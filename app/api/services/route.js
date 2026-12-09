import { sql } from "@/lib/db";
import { currentUser, clearSessionCookie } from "@/lib/auth";

export const runtime = "nodejs";

async function requireUser() {
  const uid = await currentUser();
  if (!uid) await clearSessionCookie();
  return uid;
}

function cleanHosts(value) {
  if (!Array.isArray(value) || value.length < 1 || value.length > 20) return null;
  const hosts = [...new Set(value.map((item) => String(item || "").trim().toLowerCase()))];
  if (hosts.some((host) => host.length > 253 || host.endsWith(".") ||
    !host.split(".").every((part) => /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(part)))) return null;
  return hosts;
}

export async function GET() {
  const uid = await requireUser();
  if (!uid) return Response.json({ error: "Session expired. Please log in again." }, { status: 401 });
  const services = await sql`
    SELECT s.id, s.name, s.type, s.proxy_id, s.user_instructions, s.extra_info,
      s.created_at, p.name AS proxy_name, p.is_active AS proxy_active,
      COALESCE(array_agg(h.host ORDER BY h.host) FILTER (WHERE h.host IS NOT NULL), ARRAY[]::text[]) AS hosts
    FROM services s
    JOIN proxies p ON p.id = s.proxy_id
    LEFT JOIN service_hosts h ON h.service_id = s.id
    WHERE s.user_id = ${uid}
    GROUP BY s.id, p.name, p.is_active
    ORDER BY s.created_at DESC
  `;
  return Response.json({ services });
}

export async function POST(req) {
  const uid = await requireUser();
  if (!uid) return Response.json({ error: "Session expired. Please log in again." }, { status: 401 });
  let body;
  try { body = await req.json(); } catch { return Response.json({ error: "Bad JSON" }, { status: 400 }); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return Response.json({ error: "Request body must be an object" }, { status: 400 });
  if (Object.keys(body).some((key) => !["name", "proxy_id", "hosts", "user_instructions", "extra_info"].includes(key))) {
    return Response.json({ error: "Unexpected field." }, { status: 400 });
  }
  if (typeof body.name !== "string" || typeof body.proxy_id !== "string" || (body.user_instructions != null && typeof body.user_instructions !== "string") || (body.extra_info != null && typeof body.extra_info !== "string")) return Response.json({ error: "Invalid field type." }, { status: 400 });
  const name = body.name.trim().slice(0, 100);
  const proxyId = body.proxy_id;
  const hosts = cleanHosts(body.hosts);
  const instructions = String(body.user_instructions || "").slice(0, 12000);
  const extra = String(body.extra_info || "").slice(0, 12000);
  if (!name || /[\r\n]/.test(name)) return Response.json({ error: "Enter a single-line service name." }, { status: 400 });
  if (!hosts) return Response.json({ error: "Add between 1 and 20 valid hostnames." }, { status: 400 });
  const [created] = await sql`
    WITH owned_proxy AS (
      SELECT id FROM proxies WHERE id = ${proxyId} AND user_id = ${uid}
    ), new_service AS (
      INSERT INTO services (user_id, name, type, proxy_id, user_instructions, extra_info)
      SELECT ${uid}, ${name}, 'direct', id, ${instructions}, ${extra} FROM owned_proxy
      RETURNING id, name, proxy_id
    ), new_hosts AS (
      INSERT INTO service_hosts (service_id, host)
      SELECT new_service.id, allowed.host FROM new_service CROSS JOIN unnest(${hosts}::text[]) AS allowed(host)
      RETURNING service_id
    )
    SELECT new_service.id, new_service.name, new_service.proxy_id
    FROM new_service
  `;
  if (!created) return Response.json({ error: "Selected proxy was not found." }, { status: 404 });
  return Response.json({ service: { ...created, hosts } }, { status: 201 });
}

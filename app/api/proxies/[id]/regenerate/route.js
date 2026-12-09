import { sql } from "@/lib/db";
import { currentUser, clearSessionCookie } from "@/lib/auth";
import { generateProxyKey, hashProxyKey, keyPrefix } from "@/lib/proxykey";
import { hex } from "@/lib/crypto";
import { buildSkill } from "@/lib/skill";
import { publicOrigin } from "@/lib/origin";

export const runtime = "nodejs";

async function requireUser() {
  const uid = await currentUser();
  if (!uid) await clearSessionCookie();
  return uid;
}

export async function POST(req, ctx) {
  const uid = await requireUser();
  if (!uid) return Response.json({ error: "Session expired. Please log in again." }, { status: 401 });
  const { id } = await ctx.params;

  const [proxy] = await sql`
    SELECT id, name, host FROM proxies WHERE id = ${id} AND user_id = ${uid}
  `;
  if (!proxy) return Response.json({ error: "Not found" }, { status: 404 });

  // Key slots are independent: regenerating the normal SKILL.md revokes only the
  // previous 'direct' key. A service skill key (e.g. 'service:github') is not affected.
  await sql`
    UPDATE proxy_keys SET revoked_at = now()
    WHERE proxy_id = ${id} AND revoked_at IS NULL AND scope = 'direct'
  `;

  const key = generateProxyKey();
  await sql`
    INSERT INTO proxy_keys (proxy_id, key_hash, key_prefix, scope)
    VALUES (${proxy.id}, ${hex(hashProxyKey(key))}::bytea, ${keyPrefix(key)}, 'direct')
  `;

  const origin = publicOrigin(req);
  const skill = buildSkill({
    name: proxy.name,
    host: proxy.host,
    baseUrl: `${origin}/p/${proxy.id}`,
    key,
  });

  return Response.json({ key, skill });
}

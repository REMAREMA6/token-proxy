import { sql } from "@/lib/db";
import { currentUser, clearSessionCookie } from "@/lib/auth";
import { generateProxyKey, hashProxyKey, keyPrefix } from "@/lib/proxykey";
import { hex } from "@/lib/crypto";
import { publicOrigin } from "@/lib/origin";
import { buildGitHubSkill } from "@/lib/github-skill";

export const runtime = "nodejs";

async function requireUser() {
  const uid = await currentUser();
  if (!uid) await clearSessionCookie();
  return uid;
}

export async function POST(req) {
  const uid = await requireUser();
  if (!uid) return Response.json({ error: "Session expired. Please log in again." }, { status: 401 });

  let body;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Bad JSON" }, { status: 400 });
  }

  const proxyId = String(body?.proxy_id || "");
  const [proxy] = await sql`
    SELECT id, name, host FROM proxies
    WHERE id = ${proxyId} AND user_id = ${uid}
  `;
  if (!proxy) return Response.json({ error: "GitHub proxy not found." }, { status: 404 });
  if (proxy.host !== "api.github.com") {
    return Response.json({ error: "Select a proxy whose upstream host is api.github.com." }, { status: 400 });
  }

  // Generating the GitHub skill replaces only this service's slot. The normal 'direct'
  // key keeps working, and so does the key of any other service skill.
  await sql`
    UPDATE proxy_keys SET revoked_at = now()
    WHERE proxy_id = ${proxy.id} AND revoked_at IS NULL AND scope = 'service:github'
  `;

  const key = generateProxyKey();
  await sql`
    INSERT INTO proxy_keys (proxy_id, key_hash, key_prefix, scope)
    VALUES (${proxy.id}, ${hex(hashProxyKey(key))}::bytea, ${keyPrefix(key)}, 'service:github')
  `;

  const origin = publicOrigin(req);
  const skill = buildGitHubSkill({ proxyId: proxy.id, proxyKey: key, serviceUrl: origin });
  return Response.json({ proxy_id: proxy.id, proxy_name: proxy.name, skill }, { headers: { "Cache-Control": "no-store" } });
}

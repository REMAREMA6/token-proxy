import { sql } from "@/lib/db";
import { currentUser, clearSessionCookie } from "@/lib/auth";
import { sealToken, hex } from "@/lib/crypto";
import { generateProxyKey, hashProxyKey, keyPrefix } from "@/lib/proxykey";
import { buildSkill } from "@/lib/skill";
import { publicOrigin } from "@/lib/origin";

export const runtime = "nodejs";
export const maxDuration = 60;

async function requireUser() {
  const uid = await currentUser();
  if (!uid) await clearSessionCookie();
  return uid;
}

export async function GET() {
  const uid = await requireUser();
  if (!uid) return Response.json({ error: "Session expired. Please log in again." }, { status: 401 });
  const rows = await sql`
    SELECT id, name, host, is_active, created_at
    FROM proxies WHERE user_id = ${uid}
    ORDER BY created_at DESC
  `;
  return Response.json({ proxies: rows });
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

  const name = String(body.name || "").trim().slice(0, 100);
  const value = String(body.value || "");
  let host = String(body.host || "").trim().toLowerCase();
  host = host.replace(/^https?:\/\//, "").replace(/\/.*$/, "");

  if (!name) return Response.json({ error: "Name is required" }, { status: 400 });
  if (!value) return Response.json({ error: "Token value is required" }, { status: 400 });
  if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(host)) {
    return Response.json(
      { error: "Host must look like api.github.com (no protocol, no path)" },
      { status: 400 }
    );
  }

  let proxy;
  try {
    [proxy] = await sql`
      INSERT INTO proxies (user_id, name, host)
      VALUES (${uid}, ${name}, ${host})
      RETURNING id
    `;
  } catch (e) {
    // 23503 = foreign key violation: the session points at a user row that no longer exists.
    if (String(e.code) === "23503") {
      await clearSessionCookie();
      return Response.json(
        { error: "Your session is no longer valid. Please sign up or log in again." },
        { status: 401 }
      );
    }
    return Response.json({ error: "Could not create proxy" }, { status: 500 });
  }

  const sealed = sealToken(value, proxy.id);
  await sql`
    INSERT INTO secrets (proxy_id, ciphertext, nonce, auth_tag, encrypted_dek, key_version)
    VALUES (
      ${proxy.id},
      ${hex(sealed.ciphertext)}::bytea,
      ${hex(sealed.nonce)}::bytea,
      ${hex(sealed.authTag)}::bytea,
      ${hex(sealed.encryptedDek)}::bytea,
      ${sealed.keyVersion}
    )
  `;

  const key = generateProxyKey();
  await sql`
    INSERT INTO proxy_keys (proxy_id, key_hash, key_prefix, scope)
    VALUES (${proxy.id}, ${hex(hashProxyKey(key))}::bytea, ${keyPrefix(key)}, 'direct')
  `;

  const origin = publicOrigin(req);
  const skill = buildSkill({ name, host, baseUrl: `${origin}/p/${proxy.id}`, key });

  return Response.json({ id: proxy.id, key, skill });
}

import { sql } from "@/lib/db";
import { currentUser, clearSessionCookie } from "@/lib/auth";
import { sealToken, hex } from "@/lib/crypto";
import { OracleCredentialError, parseOracleCredential } from "@/lib/oracle";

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

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return Response.json({ error: "Request body must be an object" }, { status: 400 });
  }

  const unexpectedFields = Object.keys(body).filter((field) => !["name", "value"].includes(field));
  if (unexpectedFields.length) {
    return Response.json(
      { error: "Only name and value are accepted. Hosts are configured on a service." },
      { status: 400 }
    );
  }

  const name = String(body.name || "").trim().slice(0, 100);
  const value = String(body.value || "");

  if (!name) return Response.json({ error: "Name is required" }, { status: 400 });
  if (!value) return Response.json({ error: "Token value is required" }, { status: 400 });
  if (value.trimStart().startsWith("{") && value.includes("tp_oauth")) return Response.json({ error: "Use Connect for a connected account." }, { status: 400 });
  // An Oracle Cloud key (config preview + private key) is checked before it is stored,
  // so a missing field or a wrong file is reported now, not on the first request.
  if (/-----BEGIN (?:RSA |ENCRYPTED )?PRIVATE KEY-----/.test(value)) {
    try { parseOracleCredential(value); }
    catch (error) {
      if (error instanceof OracleCredentialError) return Response.json({ error: "Oracle key: " + error.message }, { status: 400 });
      throw error;
    }
  }

  let proxy;
  try {
    [proxy] = await sql`
      INSERT INTO proxies (user_id, name)
      VALUES (${uid}, ${name})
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

  // Proxy credentials and agent instructions are now created per service.
  // Existing proxy keys remain valid for legacy /p routes.
  return Response.json({ id: proxy.id, name });
}

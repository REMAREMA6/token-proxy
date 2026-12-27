import { requireUser, sessionExpired, isUuid } from "@/lib/api";
import { sql } from "@/lib/db";
import { writeSecret } from "@/lib/secret-store";
import { OracleCredentialError, parseOracleCredential } from "@/lib/oracle";

export const runtime = "nodejs";

// Replace the saved token. The proxy, its services and their keys stay as they are.
export async function PUT(req, ctx) {
  const uid = await requireUser();
  if (!uid) return sessionExpired();
  const { id } = await ctx.params;
  if (!isUuid(id)) return Response.json({ error: "Not found" }, { status: 404 });
  const [proxy] = await sql`SELECT id FROM proxies WHERE id = ${id} AND user_id = ${uid}`;
  if (!proxy) return Response.json({ error: "Not found" }, { status: 404 });
  const body = await req.json().catch(() => null);
  const value = typeof body?.value === "string" ? body.value : "";
  if (!value.trim()) return Response.json({ error: "Paste the new token." }, { status: 400 });
  if (value.length > 32 * 1024) return Response.json({ error: "That value is too long." }, { status: 400 });
  if (/-----BEGIN (?:RSA |ENCRYPTED )?PRIVATE KEY-----/.test(value)) {
    try { parseOracleCredential(value); }
    catch (error) {
      if (error instanceof OracleCredentialError) return Response.json({ error: "Oracle key: " + error.message }, { status: 400 });
      throw error;
    }
  }
  // Pasted OAuth documents are refused: connections are only made through Connect.
  if (value.trimStart().startsWith("{") && value.includes("tp_oauth")) return Response.json({ error: "Use Connect for a connected account." }, { status: 400 });
  await writeSecret(id, value);
  return Response.json({ ok: true });
}

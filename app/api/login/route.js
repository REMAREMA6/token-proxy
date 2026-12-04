import { sql } from "@/lib/db";
import { compare } from "bcryptjs";
import { setSessionCookie } from "@/lib/auth";

export const runtime = "nodejs";

export async function POST(req) {
  let body;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Bad JSON" }, { status: 400 });
  }
  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");

  const [user] = await sql`SELECT id, password_hash FROM users WHERE email = ${email}`;
  if (!user || !(await compare(password, user.password_hash))) {
    return Response.json({ error: "Wrong email or password" }, { status: 401 });
  }
  await setSessionCookie(user.id);
  return Response.json({ ok: true });
}

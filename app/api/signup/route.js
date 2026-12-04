import { sql } from "@/lib/db";
import { hash } from "bcryptjs";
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

  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return Response.json({ error: "Enter a valid email" }, { status: 400 });
  }
  if (password.length < 8) {
    return Response.json({ error: "Password must be at least 8 characters" }, { status: 400 });
  }

  const passwordHash = await hash(password, 12);
  try {
    const [row] = await sql`
      INSERT INTO users (email, password_hash)
      VALUES (${email}, ${passwordHash})
      RETURNING id
    `;
    await setSessionCookie(row.id);
    return Response.json({ ok: true });
  } catch (e) {
    if (String(e.code) === "23505" || /duplicate/i.test(String(e.message))) {
      return Response.json({ error: "That email is already registered" }, { status: 409 });
    }
    return Response.json({ error: "Signup failed" }, { status: 500 });
  }
}

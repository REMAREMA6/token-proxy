import { requireUser, sessionExpired } from "@/lib/api";
import { loadClient, saveClient, deleteClient } from "@/lib/oauth";
import { OAUTH_PROVIDERS } from "@/lib/oauth-providers";

export const runtime = "nodejs";

const known = (p) => p === "google" || Boolean(OAUTH_PROVIDERS[p]?.needsClient);

export async function PUT(req, ctx) {
  const uid = await requireUser();
  if (!uid) return sessionExpired();
  const { provider } = await ctx.params;
  if (!known(provider)) return Response.json({ error: "Unknown service" }, { status: 404 });
  const body = await req.json().catch(() => null);
  const id = String(body?.client_id || "").trim();
  let secret = String(body?.client_secret || "").trim();
  const extra = String(body?.extra || "").trim();
  if (!id) return Response.json({ error: "Enter the client ID." }, { status: 400 });
  // Leaving the secret empty keeps the saved one, so other fields can be edited.
  if (!secret) secret = (await loadClient(uid, provider))?.secret || "";
  if (!secret) return Response.json({ error: "Enter the client secret." }, { status: 400 });
  if (OAUTH_PROVIDERS[provider]?.extra && !extra) return Response.json({ error: "Enter the " + OAUTH_PROVIDERS[provider].extra.label.toLowerCase() + "." }, { status: 400 });
  if (provider === "vercel" && !/^[a-z0-9-]+$/i.test(extra)) return Response.json({ error: "The slug is only the last part of the integration address (letters, numbers and dashes)." }, { status: 400 });
  if (id.length > 200 || secret.length > 500 || extra.length > 4000) return Response.json({ error: "A value is too long." }, { status: 400 });
  await saveClient(uid, provider, { id, secret, extra });
  return Response.json({ ok: true });
}

export async function DELETE(_req, ctx) {
  const uid = await requireUser();
  if (!uid) return sessionExpired();
  const { provider } = await ctx.params;
  if (!known(provider)) return Response.json({ error: "Unknown service" }, { status: 404 });
  await deleteClient(uid, provider);
  return Response.json({ ok: true });
}

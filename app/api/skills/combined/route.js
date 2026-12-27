import { requireUser, sessionExpired, isUuid } from "@/lib/api";
import { prepareService, issueSkill, cleanKeyName } from "@/lib/issue-skill";

export const runtime = "nodejs";

// One file holding the instructions and keys for several services.
export async function POST(req) {
  const uid = await requireUser();
  if (!uid) return sessionExpired();
  const body = await req.json().catch(() => null);
  const ids = [...new Set(Array.isArray(body?.ids) ? body.ids : [])];
  if (!ids.length) return Response.json({ error: "Tick at least one service." }, { status: 400 });
  if (ids.length > 20 || !ids.every(isUuid)) return Response.json({ error: "Tick up to 20 services." }, { status: 400 });
  const keyName = cleanKeyName(body?.name);

  // Check them all first, so one broken service does not leave the others half done.
  const prepared = [];
  for (const id of ids) {
    const one = await prepareService(uid, id);
    if (one.error) return Response.json({ error: one.service_name ? one.service_name + ": " + one.error : one.error }, { status: one.status });
    prepared.push(one);
  }
  const parts = [];
  for (const one of prepared) {
    const skill = await issueSkill(req, one, keyName);
    parts.push("# " + one.service.name.replace(/[\r\n]+/g, " ") + "\n\n" + skill.replace(/^---\n[\s\S]*?\n---\n+/, ""));
  }
  const names = prepared.map((p) => p.service.name.replace(/[\r\n]+/g, " ")).join(", ");
  const file = "---\nname: token-proxy-services\ndescription: " + JSON.stringify("Use the owner's services through Token Proxy: " + names + ". Each section has its own service ID, key and allowed hosts.") +
    "\n---\n\n" + parts.join("\n\n---\n\n");
  return new Response(file, { headers: { "content-type": "text/markdown; charset=utf-8", "content-disposition": 'attachment; filename="token-proxy-services-SKILL.md"', "cache-control": "no-store, private", pragma: "no-cache" } });
}

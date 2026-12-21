import { sql } from "@/lib/db";
import { currentUser, clearSessionCookie } from "@/lib/auth";
import { loadGoogleAccess } from "@/lib/google-service";
import { AUTOMATION_TEMPLATE_VALUES, getBuiltInAutomationTemplate, isAiProviderAutomationTemplate } from "@/lib/automation-templates";
export const runtime = "nodejs";
async function requireUser() { const uid = await currentUser(); if (!uid) await clearSessionCookie(); return uid; }
function cleanHosts(value) {
  if (!Array.isArray(value) || value.length < 1 || value.length > 20) return null;
  const hosts = [...new Set(value.map((item) => String(item || "").trim().toLowerCase()))];
  if (hosts.some((host) => host.length > 253 || host.endsWith(".") || !host.split(".").every((part) => /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(part)))) return null;
  return hosts;
}
export async function GET() {
  const uid = await requireUser();
  if (!uid) return Response.json({ error: "Session expired. Please log in again." }, { status: 401 });
  const services = await sql`SELECT s.id, s.name, s.type, s.automation_template, s.proxy_id, s.user_instructions, s.extra_info,
    s.created_at, p.name AS proxy_name, p.is_active AS proxy_active,
    COALESCE(array_agg(h.host ORDER BY h.host) FILTER (WHERE h.host IS NOT NULL), ARRAY[]::text[]) AS hosts
    FROM services s JOIN proxies p ON p.id=s.proxy_id LEFT JOIN service_hosts h ON h.service_id=s.id
    WHERE s.user_id=${uid} GROUP BY s.id,p.name,p.is_active ORDER BY s.created_at DESC`;
  return Response.json({ services });
}
export async function POST(req) {
  const uid = await requireUser();
  if (!uid) return Response.json({ error: "Session expired. Please log in again." }, { status: 401 });
  let body; try { body = await req.json(); } catch { return Response.json({ error: "Bad JSON" }, { status: 400 }); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return Response.json({ error: "Request body must be an object" }, { status: 400 });
  const allowedFields = ["name", "proxy_id", "hosts", "user_instructions", "extra_info", "type", "template"];
  if (Object.keys(body).some((key) => !allowedFields.includes(key))) return Response.json({ error: "Unexpected field." }, { status: 400 });
  if (typeof body.proxy_id !== "string" || (body.user_instructions != null && typeof body.user_instructions !== "string") || (body.extra_info != null && typeof body.extra_info !== "string")) return Response.json({ error: "Invalid field type." }, { status: 400 });
  const template = body.template == null ? "custom" : body.template;
  if (!AUTOMATION_TEMPLATE_VALUES.includes(template)) return Response.json({ error: "Invalid automation template." }, { status: 400 });
  const builtIn = template !== "custom";
  if (builtIn && body.type != null && body.type !== "automation") return Response.json({ error: "Built-in provider services must be automation services." }, { status: 400 });
  const fixedFields = template === "ssh" ? ["proxy_id", "type", "template", "name", "hosts"] : ["proxy_id", "type", "template"];
  if (builtIn && Object.keys(body).some((key) => !fixedFields.includes(key))) return Response.json({ error: "Built-in provider automation settings are fixed." }, { status: 400 });
  if (body.type != null && !["direct", "automation"].includes(body.type)) return Response.json({ error: "Invalid service type." }, { status: 400 });

  let name, hosts, type;
  if (template === "github") {
    name = "GitHub automation"; hosts = ["api.github.com"]; type = "automation";
  } else if (template === "cloudflare") {
    name = "Cloudflare automation"; hosts = ["api.cloudflare.com"]; type = "automation";
  } else if (template === "oracle") {
    // OCI endpoints are regional (<service>.<region>.oraclecloud.com). The routes apply
    // an Oracle-template-only rule that accepts any *.oraclecloud.com host.
    name = "Oracle automation"; hosts = ["oraclecloud.com"]; type = "automation";
  } else if (isAiProviderAutomationTemplate(template)) {
    const provider = getBuiltInAutomationTemplate(template);
    name = provider.name; hosts = [provider.host]; type = "automation";
  } else if (template === "google") {
    // Allowed hosts follow the Google apps ticked when the account was connected.
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.proxy_id)) return Response.json({ error: "Selected proxy was not found." }, { status: 404 });
    const access = await loadGoogleAccess(body.proxy_id, uid);
    if (!access) return Response.json({ error: "Pick a token that was saved with Connect Google." }, { status: 400 });
    hosts = access.summary.hosts;
    if (!hosts.length) return Response.json({ error: "This Google connection has no ticked app with a known host." }, { status: 400 });
    name = access.email ? ("Google automation - " + access.email).slice(0, 100) : "Google automation"; type = "automation";
  } else if (template === "ssh") {
    // The owner names the one SSH host. The command route only lets ssh reach this host.
    name = String(body.name || "SSH automation").trim().slice(0, 100); hosts = cleanHosts(body.hosts); type = "automation";
    if (hosts && hosts.length !== 1) hosts = null;
  } else if (template === "sanity") {
    name = "Sanity automation";
    // Project content APIs use <project-id>.api.sanity.io. The route applies
    // a Sanity-template-only hostname rule so every token-accessible project works.
    hosts = ["api.sanity.io"];
    type = "automation";
  } else {
    name = String(body.name || "").trim().slice(0, 100);
    hosts = cleanHosts(body.hosts);
    type = body.type === "automation" ? "automation" : "direct";
  }
  const instructions = builtIn ? "" : String(body.user_instructions || "").slice(0, 12000);
  const extra = builtIn ? "" : String(body.extra_info || "").slice(0, 12000);
  if (!name || /[\r\n]/.test(name)) return Response.json({ error: "Enter a single-line service name." }, { status: 400 });
  if (!hosts) return Response.json({ error: "Add between 1 and 20 valid hostnames." }, { status: 400 });
  const [created] = await sql`INSERT INTO services(user_id,name,type,automation_template,proxy_id,user_instructions,extra_info)
    SELECT ${uid},${name},${type},${template},id,${instructions},${extra} FROM proxies WHERE id=${body.proxy_id} AND user_id=${uid}
    RETURNING id,name,type,automation_template,proxy_id`;
  if (!created) return Response.json({ error: "Selected proxy was not found." }, { status: 404 });
  await sql`INSERT INTO service_hosts(service_id,host) SELECT ${created.id},allowed.host FROM unnest(${hosts}::text[]) AS allowed(host)`;
  return Response.json({ service: { ...created, hosts } }, { status: 201 });
}

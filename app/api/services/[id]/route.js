import { sql } from "@/lib/db";
import { currentUser, clearSessionCookie } from "@/lib/auth";
export const runtime = "nodejs";
async function requireUser() { const uid = await currentUser(); if (!uid) await clearSessionCookie(); return uid; }
function cleanHosts(value) {
  if (!Array.isArray(value) || value.length < 1 || value.length > 20) return null;
  const hosts = [...new Set(value.map((item) => String(item || "").trim().toLowerCase()))];
  if (hosts.some((host) => host.length > 253 || host.endsWith(".") || !host.split(".").every((part) => /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(part)))) return null;
  return hosts;
}
export async function GET(_req,ctx) {
  const uid=await requireUser(); if(!uid)return Response.json({error:"Session expired. Please log in again."},{status:401});
  const {id}=await ctx.params;
  const [service]=await sql`SELECT s.id,s.name,s.type,s.automation_template,s.proxy_id,s.user_instructions,s.extra_info,s.created_at,p.name AS proxy_name,
    COALESCE(array_agg(h.host ORDER BY h.host) FILTER(WHERE h.host IS NOT NULL),ARRAY[]::text[]) AS hosts
    FROM services s JOIN proxies p ON p.id=s.proxy_id LEFT JOIN service_hosts h ON h.service_id=s.id
    WHERE s.id=${id} AND s.user_id=${uid} GROUP BY s.id,p.name`;
  if(!service)return Response.json({error:"Not found"},{status:404}); return Response.json({service});
}
export async function PATCH(req,ctx) {
  const uid=await requireUser(); if(!uid)return Response.json({error:"Session expired. Please log in again."},{status:401});
  const {id}=await ctx.params; let body; try{body=await req.json();}catch{return Response.json({error:"Bad JSON"},{status:400});}
  if(!body||typeof body!=="object"||Array.isArray(body))return Response.json({error:"Request body must be an object"},{status:400});
  if(Object.keys(body).some(key=>!["name","hosts","user_instructions","extra_info"].includes(key)))return Response.json({error:"Unexpected field."},{status:400});
  if((body.user_instructions!=null&&typeof body.user_instructions!=="string")||(body.extra_info!=null&&typeof body.extra_info!=="string"))return Response.json({error:"Invalid field type."},{status:400});
  const [existing]=await sql`SELECT automation_template,type FROM services WHERE id=${id} AND user_id=${uid}`;
  if(!existing)return Response.json({error:"Not found"},{status:404});
  const instructions=String(body.user_instructions||"").slice(0,12000),extra=String(body.extra_info||"").slice(0,12000);
  if(existing.automation_template==="github"){
    if(Object.hasOwn(body,"name")||Object.hasOwn(body,"hosts"))return Response.json({error:"The built-in GitHub automation name and allowed host are fixed."},{status:400});
    const [updated]=await sql`UPDATE services SET user_instructions=${instructions},extra_info=${extra} WHERE id=${id} AND user_id=${uid} RETURNING id,name`;
    return Response.json({service:updated});
  }
  if(typeof body.name!=="string")return Response.json({error:"Invalid field type."},{status:400});
  const name=body.name.trim().slice(0,100),hosts=cleanHosts(body.hosts);
  if(!name||/[\\r\\n]/.test(name))return Response.json({error:"Enter a single-line service name."},{status:400});
  if(!hosts)return Response.json({error:"Add between 1 and 20 valid hostnames."},{status:400});
  const [updated]=await sql`UPDATE services SET name=${name},user_instructions=${instructions},extra_info=${extra} WHERE id=${id} AND user_id=${uid} RETURNING id,name`;
  if(!updated)return Response.json({error:"Not found"},{status:404});
  await sql`DELETE FROM service_hosts WHERE service_id=${id} AND host<>ALL(${hosts}::text[])`;
  await sql`INSERT INTO service_hosts(service_id,host) SELECT ${id},allowed.host FROM unnest(${hosts}::text[]) AS allowed(host) ON CONFLICT(service_id,host) DO NOTHING`;
  return Response.json({service:{...updated,hosts}});
}
export async function DELETE(_req,ctx) {
  const uid=await requireUser(); if(!uid)return Response.json({error:"Session expired. Please log in again."},{status:401});
  const {id}=await ctx.params; const rows=await sql`DELETE FROM services WHERE id=${id} AND user_id=${uid} RETURNING id`;
  if(!rows.length)return Response.json({error:"Not found"},{status:404}); return Response.json({ok:true});
}

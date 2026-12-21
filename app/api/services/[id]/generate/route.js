import { sql } from "@/lib/db";
import { currentUser, clearSessionCookie } from "@/lib/auth";
import { generateProxyKey, hashProxyKey, keyPrefix } from "@/lib/proxykey";
import { hex } from "@/lib/crypto";
import { publicOrigin } from "@/lib/origin";
import { loadGoogleAccess } from "@/lib/google-service";
import { buildGoogleAutomationSkill } from "@/lib/google-skill";
import { buildServiceSkill, buildGitHubAutomationSkill, buildSanityAutomationSkill, buildCloudflareAutomationSkill, buildOracleAutomationSkill, buildGeminiAutomationSkill, buildGroqAutomationSkill, buildKiloAutomationSkill, buildNvidiaAutomationSkill, buildInstaboxAutomationSkill } from "@/lib/service-skill";
import { buildSshAutomationSkill } from "@/lib/ssh-skill";
import { automationSkillFilename, getBuiltInAutomationTemplate, isAiProviderAutomationTemplate } from "@/lib/automation-templates";
export const runtime = "nodejs";
export async function POST(req,ctx) {
  const uid=await currentUser(); if(!uid){await clearSessionCookie();return Response.json({error:"Session expired. Please log in again."},{status:401});}
  const {id}=await ctx.params;
  const [service]=await sql`SELECT s.id,s.name,s.proxy_id,s.type,s.automation_template,s.user_instructions,s.extra_info,p.is_active,
    COALESCE(array_agg(h.host ORDER BY h.host) FILTER(WHERE h.host IS NOT NULL),ARRAY[]::text[]) AS hosts
    FROM services s JOIN proxies p ON p.id=s.proxy_id LEFT JOIN service_hosts h ON h.service_id=s.id
    WHERE s.id=${id} AND s.user_id=${uid} GROUP BY s.id,p.is_active`;
  if(!service)return Response.json({error:"Not found"},{status:404});
  if(!service.hosts.length)return Response.json({error:"Add an allowed host before generating access."},{status:400});
  if(service.automation_template==="github"&&(service.type!=="automation"||service.hosts.length!==1||service.hosts[0]!=="api.github.com"))return Response.json({error:"The built-in GitHub automation configuration is invalid. Contact support."},{status:409});
  if(service.automation_template==="sanity"&&(service.type!=="automation"||service.hosts.length!==1||service.hosts[0]!=="api.sanity.io"))return Response.json({error:"The built-in Sanity automation configuration is invalid. Contact support."},{status:409});
  if(service.automation_template==="cloudflare"&&(service.type!=="automation"||service.hosts.length!==1||service.hosts[0]!=="api.cloudflare.com"))return Response.json({error:"The built-in Cloudflare automation configuration is invalid. Contact support."},{status:409});
  if(service.automation_template==="oracle"&&(service.type!=="automation"||service.hosts.length!==1||service.hosts[0]!=="oraclecloud.com"))return Response.json({error:"The built-in Oracle automation configuration is invalid. Contact support."},{status:409});
  if(service.automation_template==="ssh"&&(service.type!=="automation"||service.hosts.length!==1))return Response.json({error:"The built-in SSH automation configuration is invalid. Contact support."},{status:409});
  const aiProvider = isAiProviderAutomationTemplate(service.automation_template) ? getBuiltInAutomationTemplate(service.automation_template) : null;
  if(aiProvider&&(service.type!=="automation"||service.hosts.length!==1||service.hosts[0]!==aiProvider.host))return Response.json({error:`The built-in ${aiProvider.label} automation configuration is invalid. Contact support.`},{status:409});
  // Google: read the permissions saved with the connection and follow them. The
  // allowed hosts are brought in line with the ticked apps before the key is made.
  let google=null;
  if(service.automation_template==="google"){
    if(service.type!=="automation")return Response.json({error:"The built-in Google automation configuration is invalid. Contact support."},{status:409});
    google=await loadGoogleAccess(service.proxy_id,uid);
    if(!google)return Response.json({error:"This token is no longer a Google connection. Connect Google again and create a new Google automation."},{status:409});
    if(!google.summary.hosts.length)return Response.json({error:"This Google connection has no ticked app with a known host."},{status:409});
    await sql`DELETE FROM service_hosts WHERE service_id=${id} AND NOT (host = ANY(${google.summary.hosts}::text[]))`;
    await sql`INSERT INTO service_hosts(service_id,host) SELECT ${id},h FROM unnest(${google.summary.hosts}::text[]) AS h WHERE NOT EXISTS (SELECT 1 FROM service_hosts x WHERE x.service_id=${id} AND x.host=h)`;
    service.hosts=google.summary.hosts;
  }
  const key=generateProxyKey();
  await sql`UPDATE service_keys SET revoked_at=now() WHERE service_id=${id} AND revoked_at IS NULL`;
  const [rotated]=await sql`INSERT INTO service_keys(service_id,key_hash,key_prefix) VALUES(${id},${hex(hashProxyKey(key))}::bytea,${keyPrefix(key)}) RETURNING id`;
  if(!rotated)return Response.json({error:"Could not generate service access."},{status:500});
  const baseUrl=`${publicOrigin(req)}/s/${service.id}`;
  const skill=service.automation_template==="google"
    ? buildGoogleAutomationSkill({service,baseUrl,key,email:google.email,summary:google.summary})
    : service.automation_template==="github"
    ? buildGitHubAutomationSkill({service,baseUrl,key})
    : service.automation_template==="sanity"
      ? buildSanityAutomationSkill({service,baseUrl,key})
      : service.automation_template==="cloudflare"
        ? buildCloudflareAutomationSkill({service,baseUrl,key})
        : service.automation_template==="oracle"
          ? buildOracleAutomationSkill({service,baseUrl,key})
          : service.automation_template==="ssh"
            ? buildSshAutomationSkill({service,baseUrl,key})
            : service.automation_template==="gemini"
              ? buildGeminiAutomationSkill({service,baseUrl,key})
              : service.automation_template==="groq"
                ? buildGroqAutomationSkill({service,baseUrl,key})
                : service.automation_template==="kilo"
                  ? buildKiloAutomationSkill({service,baseUrl,key})
                  : service.automation_template==="nvidia"
                    ? buildNvidiaAutomationSkill({service,baseUrl,key})
                    : service.automation_template==="instabox"
                    ? buildInstaboxAutomationSkill({service,baseUrl,key})
                    : buildServiceSkill({service,baseUrl,key});
  const filename=automationSkillFilename(service.automation_template,service.name);
  return new Response(skill,{status:200,headers:{"content-type":"text/markdown; charset=utf-8","content-disposition":`attachment; filename="${filename}"`,"cache-control":"no-store, private","pragma":"no-cache"}});
}

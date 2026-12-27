// Builds the SKILL.md for a service. Used by the single and the combined download.
import { sql } from "@/lib/db";
import { generateProxyKey, hashProxyKey, keyPrefix } from "@/lib/proxykey";
import { hex } from "@/lib/crypto";
import { publicOrigin } from "@/lib/origin";
import { loadGoogleAccess } from "@/lib/google-service";
import { buildGoogleAutomationSkill } from "@/lib/google-skill";
import { buildServiceSkill, buildGitHubAutomationSkill, buildSanityAutomationSkill, buildCloudflareAutomationSkill, buildOracleAutomationSkill, buildGeminiAutomationSkill, buildGroqAutomationSkill, buildKiloAutomationSkill, buildNvidiaAutomationSkill, buildInstaboxAutomationSkill } from "@/lib/service-skill";
import { buildSshAutomationSkill } from "@/lib/ssh-skill";
import { automationSkillFilename, getBuiltInAutomationTemplate, isAiProviderAutomationTemplate } from "@/lib/automation-templates";

const fail=(status,error)=>({status,error});

// Every check happens here, before any key is created or revoked.
export async function prepareService(uid,id) {
  const [service]=await sql`SELECT s.id,s.name,s.proxy_id,s.type,s.automation_template,s.user_instructions,s.extra_info,p.is_active,
    COALESCE(array_agg(h.host ORDER BY h.host) FILTER(WHERE h.host IS NOT NULL),ARRAY[]::text[]) AS hosts
    FROM services s JOIN proxies p ON p.id=s.proxy_id LEFT JOIN service_hosts h ON h.service_id=s.id
    WHERE s.id=${id} AND s.user_id=${uid} GROUP BY s.id,p.is_active`;
  if(!service)return fail(404,"Not found");
  if(!service.hosts.length)return fail(400,"Add an allowed host before generating access.");
  if(service.automation_template==="github"&&(service.type!=="automation"||service.hosts.length!==1||service.hosts[0]!=="api.github.com"))return fail(409,"The built-in GitHub automation configuration is invalid. Contact support.");
  if(service.automation_template==="sanity"&&(service.type!=="automation"||service.hosts.length!==1||service.hosts[0]!=="api.sanity.io"))return fail(409,"The built-in Sanity automation configuration is invalid. Contact support.");
  if(service.automation_template==="cloudflare"&&(service.type!=="automation"||service.hosts.length!==1||service.hosts[0]!=="api.cloudflare.com"))return fail(409,"The built-in Cloudflare automation configuration is invalid. Contact support.");
  if(service.automation_template==="oracle"&&(service.type!=="automation"||service.hosts.length!==1||service.hosts[0]!=="oraclecloud.com"))return fail(409,"The built-in Oracle automation configuration is invalid. Contact support.");
  if(service.automation_template==="ssh"&&(service.type!=="automation"||service.hosts.length!==1))return fail(409,"The built-in SSH automation configuration is invalid. Contact support.");
  const aiProvider = isAiProviderAutomationTemplate(service.automation_template) ? getBuiltInAutomationTemplate(service.automation_template) : null;
  if(aiProvider&&(service.type!=="automation"||service.hosts.length!==1||service.hosts[0]!==aiProvider.host))return fail(409,`The built-in ${aiProvider.label} automation configuration is invalid. Contact support.`);
  // Google: read the permissions saved with the connection and follow them. The
  // allowed hosts are brought in line with the ticked apps before the key is made.
  let google=null;
  if(service.automation_template==="google"){
    if(service.type!=="automation")return fail(409,"The built-in Google automation configuration is invalid. Contact support.");
    google=await loadGoogleAccess(service.proxy_id,uid);
    if(!google)return fail(409,"This token is no longer a Google connection. Connect Google again and create a new Google automation.");
    if(!google.summary.hosts.length)return fail(409,"This Google connection has no ticked app with a known host.");
    await sql`DELETE FROM service_hosts WHERE service_id=${id} AND NOT (host = ANY(${google.summary.hosts}::text[]))`;
    await sql`INSERT INTO service_hosts(service_id,host) SELECT ${id},h FROM unnest(${google.summary.hosts}::text[]) AS h WHERE NOT EXISTS (SELECT 1 FROM service_hosts x WHERE x.service_id=${id} AND x.host=h)`;
    service.hosts=google.summary.hosts;
  }
  return {service,google};
}

// A new key replaces only the unrevoked key with the same name.
export async function issueSkill(req,{service,google},keyName) {
  const id=service.id;
  const key=generateProxyKey();
  await sql`UPDATE service_keys SET revoked_at=now() WHERE service_id=${id} AND revoked_at IS NULL AND COALESCE(name,'default')=${keyName}`;
  const [rotated]=await sql`INSERT INTO service_keys(service_id,key_hash,key_prefix,name) VALUES(${id},${hex(hashProxyKey(key))}::bytea,${keyPrefix(key)},${keyName}) RETURNING id`;
  if(!rotated)throw new Error("Could not create a service key");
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
  return skill;
}

export function cleanKeyName(value) {
  return String(value||"").replace(/[\u0000-\u001f]+/g," ").trim().slice(0,40)||"default";
}

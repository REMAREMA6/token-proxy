import { requireUser, sessionExpired, isUuid } from "@/lib/api";
import { prepareService, issueSkill, cleanKeyName } from "@/lib/issue-skill";
import { automationSkillFilename } from "@/lib/automation-templates";
export const runtime = "nodejs";
export async function POST(req,ctx) {
  const uid=await requireUser(); if(!uid)return sessionExpired();
  const {id}=await ctx.params;
  if(!isUuid(id))return Response.json({error:"Not found"},{status:404});
  const body=await req.json().catch(()=>({}));
  const prepared=await prepareService(uid,id);
  if(prepared.error)return Response.json({error:prepared.error},{status:prepared.status});
  const skill=await issueSkill(req,prepared,cleanKeyName(body?.name));
  const filename=automationSkillFilename(prepared.service.automation_template,prepared.service.name);
  return new Response(skill,{status:200,headers:{"content-type":"text/markdown; charset=utf-8","content-disposition":`attachment; filename="${filename}"`,"cache-control":"no-store, private","pragma":"no-cache"}});
}

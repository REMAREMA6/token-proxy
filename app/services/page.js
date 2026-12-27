import Link from "next/link";
import {redirect} from "next/navigation";
import {currentUser} from "@/lib/auth";
import {sql} from "@/lib/db";
import AppShell from "@/components/AppShell";
import ServiceList from "@/components/ServiceList";
import { AI_PROVIDER_AUTOMATION_TEMPLATES, automationTemplateBadge, automationTemplateTypeLabel, getBuiltInAutomationTemplate } from "@/lib/automation-templates";
export const metadata={title:"Services – Token Proxy"};
export const dynamic="force-dynamic";
export default async function ServicesPage(){
 const uid=await currentUser();if(!uid)redirect("/api/logout?next=/login");
 const services=await sql`SELECT s.id,s.name,s.type,s.automation_template,p.name AS proxy_name,p.is_active,
  COALESCE(array_agg(h.host ORDER BY h.host) FILTER(WHERE h.host IS NOT NULL),ARRAY[]::text[]) AS hosts
  FROM services s JOIN proxies p ON p.id=s.proxy_id LEFT JOIN service_hosts h ON h.service_id=s.id
  WHERE s.user_id=${uid} GROUP BY s.id,p.name,p.is_active ORDER BY s.created_at DESC`;
 const items=[["github","GitHub"],["sanity","Sanity"],["cloudflare","Cloudflare"],["oracle","Oracle"],["google","Google"],["ssh","SSH"],
  ...AI_PROVIDER_AUTOMATION_TEMPLATES.map(t=>[t,getBuiltInAutomationTemplate(t).label])];
 // One "New service" menu instead of a wall of buttons.
 const createMenu=<details className="menu"><summary className="btn btn-primary">+ New service</summary><div className="menu-list">
   <Link href="/services/new">Direct service</Link><Link href="/services/new?type=automation">Custom automation</Link>
   {items.map(([t,label])=><Link key={t} href={`/services/new?type=${t}`}>{label} automation</Link>)}
  </div></details>;
 const rows=services.map(s=>({id:s.id,name:s.name,proxy_name:s.proxy_name,is_active:s.is_active,hostCount:s.hosts.length,badge:automationTemplateBadge(s.automation_template,s.type),typeLabel:automationTemplateTypeLabel(s.automation_template,s.type)}));
 return <AppShell><div className="page"><div className="hero"><h1>Your <em>services.</em></h1><p>Services connect saved tokens to specific allowed hosts. One proxy can be shared by multiple services.</p></div>
  <div className="actions" style={{marginTop:0,marginBottom:22,justifyContent:"space-between"}}><span className="muted">{services.length} {services.length===1?"service":"services"}</span>{createMenu}</div>
  {rows.length?<ServiceList services={rows}/>:<div className="card empty"><h2>No services yet</h2><p>Press “New service” above to create one.</p></div>}
 </div></AppShell>;
}

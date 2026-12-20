import Link from "next/link";
import {redirect} from "next/navigation";
import {currentUser} from "@/lib/auth";
import {sql} from "@/lib/db";
import AppShell from "@/components/AppShell";
import { AI_PROVIDER_AUTOMATION_TEMPLATES, automationTemplateBadge, automationTemplateTypeLabel, getBuiltInAutomationTemplate } from "@/lib/automation-templates";
export const dynamic="force-dynamic";
export default async function ServicesPage(){
 const uid=await currentUser();if(!uid)redirect("/api/logout?next=/login");
 const services=await sql`SELECT s.id,s.name,s.type,s.automation_template,p.name AS proxy_name,p.is_active,
  COALESCE(array_agg(h.host ORDER BY h.host) FILTER(WHERE h.host IS NOT NULL),ARRAY[]::text[]) AS hosts
  FROM services s JOIN proxies p ON p.id=s.proxy_id LEFT JOIN service_hosts h ON h.service_id=s.id
  WHERE s.user_id=${uid} GROUP BY s.id,p.name,p.is_active ORDER BY s.created_at DESC`;
 const providerLinks=AI_PROVIDER_AUTOMATION_TEMPLATES.map(template=>{
  const provider=getBuiltInAutomationTemplate(template);
  return <Link key={template} className="btn" href={`/services/new?type=${template}`}>+ {provider.name}</Link>;
 });
 const createLinks=<div className="actions" style={{margin:0,flexWrap:"wrap"}}><Link className="btn" href="/services/new?type=github">+ GitHub automation</Link><Link className="btn" href="/services/new?type=sanity">+ Sanity automation</Link><Link className="btn" href="/services/new?type=cloudflare">+ Cloudflare automation</Link><Link className="btn" href="/services/new?type=oracle">+ Oracle automation</Link><Link className="btn" href="/services/new?type=google">+ Google automation</Link><Link className="btn" href="/services/new?type=ssh">+ SSH automation</Link>{providerLinks}<Link className="btn" href="/services/new?type=automation">+ Custom automation</Link><Link className="btn btn-primary" href="/services/new">+ Direct service</Link></div>;
 return <AppShell><div className="page"><div className="hero"><h1>Your <em>services.</em></h1><p>Services connect saved tokens to specific allowed hosts. One proxy can be shared by multiple services.</p></div>
  <div className="actions" style={{marginTop:0,marginBottom:22,justifyContent:"space-between"}}><span className="muted">{services.length} {services.length===1?"service":"services"}</span>{createLinks}</div>
  {services.length?<div className="card">{services.map(service=><div className="row service-row" key={service.id}>
   <Link className="who" href={`/services/${service.id}`}><span className="avatar">{automationTemplateBadge(service.automation_template,service.type)}</span><div><h3>{service.name}</h3><small className="muted">Uses {service.proxy_name}</small></div></Link>
   <div className="metric"><small>Type</small><strong>{automationTemplateTypeLabel(service.automation_template,service.type)}</strong></div>
   <div className="metric"><small>Allowed hosts</small><strong>{service.hosts.length}</strong></div>
   <div className="metric"><small>Proxy status</small><strong>{service.is_active?"On":"Paused"}</strong></div>
   <Link className="btn" href={`/services/${service.id}`}>Manage</Link>
  </div>)}</div>:<div className="card empty"><h3>No services yet</h3><p>Create a direct service, a custom automation service, or a built-in provider automation.</p>{createLinks}</div>}
 </div></AppShell>;
}

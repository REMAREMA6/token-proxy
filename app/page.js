import { redirect } from "next/navigation";
import Link from "next/link";
import { currentUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { ago } from "@/lib/format";
import ProxyList from "@/components/ProxyList";
import AppShell from "@/components/AppShell";
import Flow from "@/components/Flow";
import { automationTemplateBadge, automationTemplateTypeLabel } from "@/lib/automation-templates";

export const dynamic = "force-dynamic";

export const metadata = { title: "Proxies – Token Proxy" };
export default async function Home() {
 const uid=await currentUser();
 if(!uid) redirect("/api/logout?next=/login");
 const proxies=await sql`SELECT id,name,host,is_active,created_at FROM proxies WHERE user_id=${uid} ORDER BY created_at DESC`;
 const daily=await sql`SELECT l.proxy_id, floor(extract(epoch from (now()-l.created_at))/86400)::int AS age, count(*)::int AS n FROM request_logs l JOIN proxies p ON p.id=l.proxy_id WHERE p.user_id=${uid} AND l.created_at > now() - interval '7 days' GROUP BY 1,2`;
 const latest=await sql`SELECT l.proxy_id, max(l.created_at) AS last_request FROM request_logs l JOIN proxies p ON p.id=l.proxy_id WHERE p.user_id=${uid} GROUP BY 1`;
 const services=await sql`SELECT s.id,s.name,s.type,s.automation_template,p.name AS proxy_name,p.is_active,
  COALESCE(array_agg(h.host ORDER BY h.host) FILTER(WHERE h.host IS NOT NULL),ARRAY[]::text[]) AS hosts
  FROM services s JOIN proxies p ON p.id=s.proxy_id LEFT JOIN service_hosts h ON h.service_id=s.id
  WHERE s.user_id=${uid} GROUP BY s.id,p.name,p.is_active ORDER BY s.created_at DESC LIMIT 6`;
 const rows=proxies.map(p=>{
  const days=Array(7).fill(0);
  for(const d of daily) if(d.proxy_id===p.id&&d.age>=0&&d.age<7) days[6-d.age]=d.n;
  return {id:p.id,name:p.name,host:p.host,is_active:p.is_active,days,last:ago(latest.find(x=>x.proxy_id===p.id)?.last_request)};
 });
 const on=rows.filter(x=>x.is_active).length;
 return <AppShell><div className="page">
  <div className="hero"><h1>Your agents get access.<br/>Your token <em>stays here.</em></h1><p>{rows.length} {rows.length===1?"proxy":"proxies"} · {on} switched on · {services.length} recent {services.length===1?"service":"services"}</p></div>
  <Flow/>
  <section aria-labelledby="home-proxies-heading">
   <div className="home-section-head"><h2 id="home-proxies-heading">Proxies</h2><Link href="/new" className="btn btn-primary">+ Add token</Link></div>
   <ProxyList initial={rows}/>
  </section>
  <section className="home-services" aria-labelledby="home-services-heading">
   <div className="home-section-head"><div><h2 id="home-services-heading">Services</h2><p>Choose which hosts each agent can reach through a proxy.</p></div><Link href="/services" className="btn">All services</Link></div>
   {services.length ? <div className="card home-service-list">{services.map(service=><Link className="home-service" href={`/services/${service.id}`} key={service.id}>
    <span className="avatar" aria-hidden="true">{automationTemplateBadge(service.automation_template,service.type)}</span>
    <span className="home-service-main"><strong>{service.name}</strong><small>Uses {service.proxy_name} · {automationTemplateTypeLabel(service.automation_template,service.type,{automation:"Automation",direct:"Direct service"})}</small><small>{service.hosts.join(", ") || "No allowed hosts yet"}</small></span>
    <span className={`pill ${service.is_active?"":"off"}`}>{service.is_active?"Proxy on":"Proxy paused"}</span><span className="home-service-arrow" aria-hidden="true">→</span>
   </Link>)}</div> : <div className="card empty home-services-empty"><h3>No services yet</h3><p>Create a service to give an agent access to selected hosts through one of your proxies.</p><Link className="btn btn-primary" href="/services/new">Create a service</Link></div>}
   {services.length===6 ? <p className="home-more"><Link href="/services">View all services →</Link></p> : null}
  </section>
 </div></AppShell>;
}

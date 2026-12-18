import {redirect,notFound} from "next/navigation";
import Link from "next/link";
import {currentUser} from "@/lib/auth";
import {sql} from "@/lib/db";
import AppShell from "@/components/AppShell";
import ServiceForm from "@/components/ServiceForm";
import ServiceActions from "@/components/ServiceActions";
export const dynamic="force-dynamic";
export default async function ServiceDetailPage({params}){
 const uid=await currentUser();if(!uid)redirect("/api/logout?next=/login");const {id}=await params;
 const [service]=await sql`SELECT s.id,s.name,s.type,s.automation_template,s.proxy_id,s.user_instructions,s.extra_info,s.created_at,p.name AS proxy_name,p.is_active,
  COALESCE(array_agg(h.host ORDER BY h.host) FILTER(WHERE h.host IS NOT NULL),ARRAY[]::text[]) AS hosts
  FROM services s JOIN proxies p ON p.id=s.proxy_id LEFT JOIN service_hosts h ON h.service_id=s.id
  WHERE s.id=${id} AND s.user_id=${uid} GROUP BY s.id,p.name,p.is_active`;
 if(!service)notFound();const builtIn=service.automation_template!=="custom";
 const typeLabel=service.automation_template==="github"?"GitHub automation":service.automation_template==="sanity"?"Sanity automation":service.automation_template==="cloudflare"?"Cloudflare automation":service.automation_template==="oracle"?"Oracle automation":service.automation_template==="ssh"?"SSH automation":service.type==="automation"?"Custom automation":"Direct service";
 return <AppShell><div className="page narrow"><Link className="back" href="/services">← All services</Link>
  <div className="hero"><h1>{service.name}</h1><p>{typeLabel} · connected to {service.proxy_name} · proxy {service.is_active?"on":"paused"}</p></div>
  <section className="card"><div className="card-head"><h2>Generate agent access</h2></div><div className="card-body"><ServiceActions service={service}/></div></section>
  {builtIn?<section className="card"><div className="card-body"><p>This built-in provider automation is a fixed product template. Its instructions and provider host configuration cannot be edited.</p><p><strong>Allowed hosts</strong></p><ul>{service.hosts.map(host=><li key={host}><code>{host}</code></li>)}</ul></div></section>:<section className="card"><div className="card-head"><h2>Edit service</h2></div><div className="card-body"><ServiceForm proxies={[]} service={service} type={service.type} template={service.automation_template}/></div></section>}
 </div></AppShell>;
}

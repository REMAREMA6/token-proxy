import { redirect } from "next/navigation";
import Link from "next/link";
import { currentUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import ProxyList from "@/components/ProxyList";
import AppShell from "@/components/AppShell";

export const dynamic = "force-dynamic";

export default async function Home() {
 const uid=await currentUser();
 if(!uid) redirect("/api/logout?next=/login");
 const rows=await sql`SELECT id,name,host,is_active,created_at FROM proxies WHERE user_id=${uid} ORDER BY created_at DESC`;
 const active=rows.filter(x=>x.is_active).length;
 const total=rows.length;
 return <AppShell section="overview"><div className="page-wrap">
  <div className="page-heading"><div><div className="eyebrow">Workspace overview</div><h1>Your credential gateway</h1><p>Manage secure API access for your AI agents. Your original credentials stay encrypted on the server.</p></div><Link className="btn btn-primary" href="/new"><span>＋</span> Add a proxy</Link></div>
  <div className="stats-grid">
   <div className="panel stat-card"><div className="stat-top">Total proxies <span className="stat-icon"><span>⌘</span></span></div><div className="stat-value">{total}</div><div className="stat-foot">Credentials managed in this workspace</div></div>
   <div className="panel stat-card"><div className="stat-top">Active proxies <span className="stat-icon">↗</span></div><div className="stat-value">{active}</div><div className="stat-foot">Currently enabled for agent requests</div></div>
   <div className="panel stat-card"><div className="stat-top">Disabled proxies <span className="stat-icon">Ⅱ</span></div><div className="stat-value">{total-active}</div><div className="stat-foot">Paused by you</div></div>
   <div className="panel stat-card"><div className="stat-top">Security posture <span className="stat-icon">◇</span></div><div className="stat-value" style={{fontSize:19,marginTop:17}}>Protected</div><div className="stat-foot">Upstream tokens are encrypted at rest</div></div>
  </div>
  <div className="dashboard-grid">
   <section className="panel" id="proxies"><div className="panel-head"><div><h2>Your proxies</h2><p>Endpoints and access status</p></div><Link className="table-action" href="/new">Add new +</Link></div><ProxyList initial={rows}/></section>
   <section className="panel" id="activity"><div className="panel-head"><div><h2>Security at a glance</h2><p>How Token Proxy protects your integrations</p></div></div><div className="panel-body"><div className="activity-list"><div className="activity-item"><div className="activity-mark">◆</div><div><strong>Encrypted upstream credentials</strong><span>Real API tokens are encrypted before storage.</span></div></div><div className="activity-item"><div className="activity-mark">⌁</div><div><strong>Host-locked routing</strong><span>Each proxy is restricted to its configured upstream host.</span></div></div><div className="activity-item"><div className="activity-mark">◈</div><div><strong>Revocable agent keys</strong><span>Regenerate a key to revoke the previous credential.</span></div></div><div className="activity-item"><div className="activity-mark">◎</div><div><strong>Request visibility</strong><span>Review recent request metadata on each proxy.</span></div></div></div></div></section>
  </div>
 </div></AppShell>;
}
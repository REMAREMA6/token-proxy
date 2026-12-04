import {redirect,notFound} from "next/navigation";
import Link from "next/link";
import {currentUser} from "@/lib/auth";
import {sql} from "@/lib/db";
import ProxyControls from "@/components/ProxyControls";
import CopyButton from "@/components/CopyButton";
import AppShell from "@/components/AppShell";

export const dynamic="force-dynamic";
export default async function ProxyDetail({params}){
 const uid=await currentUser(); if(!uid)redirect("/api/logout?next=/login"); const {id}=await params;
 const [proxy]=await sql`SELECT id,name,host,is_active,created_at FROM proxies WHERE id=${id} AND user_id=${uid}`; if(!proxy)notFound();
 const keys=await sql`SELECT key_prefix,revoked_at,last_used_at,created_at FROM proxy_keys WHERE proxy_id=${id} ORDER BY created_at DESC LIMIT 10`;
 const logs=await sql`SELECT method,path,status,created_at FROM request_logs WHERE proxy_id=${id} ORDER BY created_at DESC LIMIT 50`;
 const endpoint=`/p/${proxy.id}`;
 return <AppShell section="proxies"><div className="page-wrap">
  <div className="page-heading"><div><div className="eyebrow"><Link href="/">Workspace</Link> / Proxy details</div><h1>{proxy.name}</h1><p>Manage the endpoint, access credentials and request history for this integration.</p></div><Link className="btn btn-quiet" href="/">← All proxies</Link></div>
  <div className="detail-grid">
   <div className="detail-stack">
    <section className="panel"><div className="panel-head"><div><h2>Proxy endpoint</h2><p>Use this base URL in your agent&apos;s API requests.</p></div><span className={"status-pill"+(proxy.is_active?"":" off")}><i/>{proxy.is_active?"Active":"Disabled"}</span></div><div className="panel-body"><div className="endpoint-box"><code>{endpoint}</code><CopyButton value={endpoint} label="Copy URL"/></div><p className="muted small" style={{margin:"10px 0 0"}}>Upstream host is locked to <code className="mono">{proxy.host}</code>. The agent cannot override the destination host.</p></div></section>
    <section className="panel"><div className="panel-head"><div><h2>Request activity</h2><p>Latest request metadata recorded by this proxy</p></div><span className="small muted">{logs.length} shown</span></div>{logs.length===0?<div className="empty-state"><div className="empty-icon">⌁</div><h3>No requests recorded yet</h3><p>Once an agent or client calls this endpoint, request metadata will appear here.</p></div>:<div style={{overflowX:"auto"}}><table className="key-table"><thead><tr><th>Time</th><th>Method</th><th>Path</th><th>Status</th></tr></thead><tbody>{logs.map((l,i)=><tr key={i}><td className="muted">{new Date(l.created_at).toLocaleString()}</td><td><span className="mono">{l.method}</span></td><td><code className="mono">{l.path}</code></td><td><span className={"status-pill"+(l.status>=400?" off":"")}>{l.status}</span></td></tr>)}</tbody></table></div>}</section>
    <section className="panel"><div className="panel-head"><div><h2>Key history</h2><p>Generated proxy credentials and revocation state</p></div></div>{keys.length===0?<div className="panel-body muted small">No key history available.</div>:<div style={{overflowX:"auto"}}><table className="key-table"><thead><tr><th>Key prefix</th><th>Created</th><th>Last used</th><th>State</th></tr></thead><tbody>{keys.map((k,i)=><tr key={i}><td className="mono">{k.key_prefix}…</td><td>{new Date(k.created_at).toLocaleDateString()}</td><td>{k.last_used_at?new Date(k.last_used_at).toLocaleString():"—"}</td><td><span className={"status-pill"+(k.revoked_at?" off":"")}>{k.revoked_at?"Revoked":"Active"}</span></td></tr>)}</tbody></table></div>}</section>
   </div>
   <div className="detail-stack"><section className="panel"><div className="panel-head"><div><h2>Proxy controls</h2><p>Pause access or rotate its credential.</p></div></div><div className="panel-body"><ProxyControls id={proxy.id} name={proxy.name} active={proxy.is_active}/></div></section>
    <section className="panel"><div className="panel-head"><div><h2>Configuration</h2><p>Connection details</p></div></div><div className="panel-body"><div className="small muted">UPSTREAM HOST</div><div className="mono" style={{margin:"5px 0 15px",fontSize:11}}>{proxy.host}</div><div className="small muted">CREATED</div><div style={{fontSize:11,marginTop:5}}>{new Date(proxy.created_at).toLocaleString()}</div></div></section>
   </div>
  </div>
 </div></AppShell>;
}
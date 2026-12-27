import {redirect,notFound} from "next/navigation";
import Link from "next/link";
import {currentUser} from "@/lib/auth";
import {sql} from "@/lib/db";
import {ago,when} from "@/lib/format";
import ProxyControls from "@/components/ProxyControls";
import CopyButton from "@/components/CopyButton";
import AppShell from "@/components/AppShell";
import TokenAccess from "@/components/TokenAccess";
import {connectionKind} from "@/lib/oauth";
import LogTable from "@/components/LogTable";

export const dynamic="force-dynamic";
export const metadata = { title: "Proxy – Token Proxy" };
export default async function ProxyDetail({params}){
 const uid=await currentUser(); if(!uid)redirect("/api/logout?next=/login"); const {id}=await params;
 const [proxy]=await sql`SELECT id,name,host,is_active,created_at FROM proxies WHERE id=${id} AND user_id=${uid}`; if(!proxy)notFound();
 const keys=await sql`SELECT key_prefix,revoked_at,last_used_at,created_at FROM proxy_keys WHERE proxy_id=${id} ORDER BY created_at DESC LIMIT 10`;
 const logs=await sql`SELECT method,path,status,created_at FROM request_logs WHERE proxy_id=${id} ORDER BY created_at DESC LIMIT 50`;
 const endpoint=`/p/${proxy.id}`;
 const kind=await connectionKind(proxy.id);
 return <AppShell><div className="page">
  <Link className="back" href="/">← All proxies</Link>
  <div className="hero"><h1>{proxy.name}</h1><p>{proxy.host?<>Legacy proxy route locked to <code>{proxy.host}</code></>:<>Token saved. Connect it to a service to configure allowed hosts and agent access.</>} · created {when(proxy.created_at)}</p></div>
  {proxy.host?<section className="card"><div className="card-head"><h2>Proxy endpoint</h2></div><div className="card-body"><div className="copyline"><code>{endpoint}</code><CopyButton value={endpoint} label="Copy path"/></div></div></section>:null}
  <section className="card"><div className="card-head"><h2>Token</h2></div><div className="card-body"><TokenAccess id={proxy.id} kind={kind}/></div></section>
  <section className="card"><div className="card-head"><h2>Access</h2></div><div className="card-body"><ProxyControls id={proxy.id} name={proxy.name} active={proxy.is_active}/></div></section>
  <section className="card"><div className="card-head"><h2>Request activity</h2><span className="muted">{logs.length} shown</span></div><div className="card-body">{logs.length?<LogTable logs={logs}/>:<p className="muted">No requests recorded yet.</p>}</div></section>
  <section className="card"><div className="card-head"><h2>Key history</h2></div><div className="card-body">{keys.length?<div className="table-wrap"><table><thead><tr><th>Key starts with</th><th>Created</th><th>Last used</th><th>State</th></tr></thead><tbody>{keys.map((k,i)=><tr key={i}><td><code>{k.key_prefix}…</code></td><td>{when(k.created_at)}</td><td>{ago(k.last_used_at)}</td><td><span className={"pill"+(k.revoked_at?" off":"")}>{k.revoked_at?"Revoked":"Active"}</span></td></tr>)}</tbody></table></div>:<p className="muted">No proxy keys. Agent access is configured through a service.</p>}</div></section>
 </div></AppShell>;
}

"use client";
import Link from "next/link";
import {useState} from "react";
import {useRouter} from "next/navigation";
import {logoutNow} from "@/lib/client-auth";

export default function ProxyList({initial=[]}) {
 const [rows,setRows]=useState(initial); const [busy,setBusy]=useState(null); const router=useRouter();
 async function toggle(id,next){
  setBusy(id); const previous=rows; setRows(r=>r.map(x=>x.id===id?{...x,is_active:next}:x));
  try{const r=await fetch(`/api/proxies/${id}`,{method:"PATCH",headers:{"content-type":"application/json"},body:JSON.stringify({is_active:next})});
   if(r.status===401){logoutNow();return;} if(!r.ok)throw new Error("Could not update proxy"); router.refresh();
  }catch{setRows(previous);}finally{setBusy(null);}
 }
 if(!rows.length)return <div className="empty-state"><div className="empty-icon">⌁</div><h3>Your first proxy starts here</h3><p>Add an upstream API token to create a secure endpoint and an agent-ready SKILL.md file.</p><Link className="btn btn-primary" href="/new">＋ Create your first proxy</Link></div>;
 return <div style={{overflowX:"auto"}}><table className="proxy-table"><thead><tr><th>Proxy</th><th>Status</th><th>Created</th><th>Manage</th></tr></thead><tbody>{rows.map(p=><tr key={p.id}>
  <td><Link href={`/proxies/${p.id}`}><div className="proxy-name">{p.name}</div><div className="proxy-host">{p.host}</div></Link></td>
  <td><span className={"status-pill"+(p.is_active?"":" off")}><i/>{p.is_active?"Active":"Disabled"}</span></td>
  <td className="muted small">{new Date(p.created_at).toLocaleDateString(undefined,{month:"short",day:"numeric",year:"numeric"})}</td>
  <td><div style={{display:"flex",gap:7,alignItems:"center"}}><button className="btn btn-quiet" style={{padding:"6px 9px",fontSize:9}} disabled={busy===p.id} onClick={()=>toggle(p.id,!p.is_active)}>{busy===p.id?"Saving…":p.is_active?"Pause":"Enable"}</button><Link className="table-action" href={`/proxies/${p.id}`}>Open ↗</Link></div></td>
 </tr>)}</tbody></table></div>;
}
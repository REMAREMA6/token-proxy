"use client";
import Link from "next/link";
import {useState} from "react";
import {useRouter} from "next/navigation";
import {logoutNow} from "@/lib/client-auth";

export default function ProxyList({initial=[]}) {
 const [rows,setRows]=useState(initial); const [busy,setBusy]=useState(null); const [error,setError]=useState(""); const router=useRouter();
 async function toggle(id,next){
  setBusy(id); setError(""); const previous=rows; setRows(r=>r.map(x=>x.id===id?{...x,is_active:next}:x));
  try{const r=await fetch(`/api/proxies/${id}`,{method:"PATCH",headers:{"content-type":"application/json"},body:JSON.stringify({is_active:next})});
   if(r.status===401){logoutNow();return;} if(!r.ok)throw new Error(); router.refresh();
  }catch{setRows(previous);setError("Could not update the proxy. Try again.");}finally{setBusy(null);}
 }
 if(!rows.length)return <div className="card empty"><h3>Your first proxy starts here</h3><p>Add an API token now. You can connect it to a service and configure allowed hosts later.</p><Link className="btn btn-primary" href="/new">Create your first proxy</Link></div>;
 return <>
  {error?<p className="error-text" role="alert">{error}</p>:null}
  <div className="card">{rows.map(p=>{const max=Math.max(1,...p.days);const total=p.days.reduce((a,b)=>a+b,0);return <div className="row" key={p.id}>
   <Link className="who" href={`/proxies/${p.id}`}><span className="avatar" aria-hidden="true">{p.name.slice(0,1)}</span><div><h3>{p.name}</h3>{p.host?<code>{p.host}</code>:<small className="muted">No service host assigned yet</small>}</div></Link>
   <div className={"spark"+(p.is_active?"":" off")} role="img" aria-label={`Requests per day, oldest first: ${p.days.join(", ")}`}>{p.days.map((n,i)=><i key={i} style={{height:`${n/max*100}%`}}/>)}</div>
   <div className="metric"><small>Requests, 7 days</small><strong>{total.toLocaleString("en-US")}</strong></div>
   <div className="metric"><small>Last request</small><strong>{p.last}</strong></div>
   <button type="button" className="switch" role="switch" aria-checked={p.is_active} aria-label={`${p.name} access`} disabled={busy===p.id} onClick={()=>toggle(p.id,!p.is_active)}><i/>{p.is_active?"On":"Paused"}</button>
   <Link className="go" href={`/proxies/${p.id}`} aria-label={`Open ${p.name}`}>→</Link>
  </div>;})}</div>
 </>;
}

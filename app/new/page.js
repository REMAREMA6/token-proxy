"use client";
import {useState} from "react";
import Link from "next/link";
import {logoutNow} from "@/lib/client-auth";
import AppShell from "@/components/AppShell";
function download(filename,text){const blob=new Blob([text],{type:"text/markdown"});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(url);}
export default function NewTokenPage(){
 const [name,setName]=useState("");const [value,setValue]=useState("");const [host,setHost]=useState("");const [busy,setBusy]=useState(false);const [err,setErr]=useState("");const [result,setResult]=useState(null);
 async function submit(e){e.preventDefault();setBusy(true);setErr("");try{const r=await fetch("/api/proxies",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({name,value,host})});const j=await r.json().catch(()=>({}));if(r.status===401){logoutNow();return;}if(!r.ok)throw new Error(j.error||"Could not create proxy.");setResult(j);}catch(e){setErr(e.message||"Network error");setBusy(false);}}
 const filename=`${(name||"proxy").replace(/[^a-z0-9]+/gi,"-")}-SKILL.md`;
 if(result)return <AppShell><div className="page narrow">
  <div className="hero"><h1>Your proxy is <em>ready.</em></h1><p>Your token is stored encrypted. The key below is for your agent.</p></div>
  <div className="card"><div className="card-body" style={{paddingTop:26}}>
   <div className="note">This key is shown only once. Treat the key and the file like a password.</div>
   <div className="copyline"><code>{result.key}</code></div>
   <div className="actions"><Link href={`/proxies/${result.id}`} className="btn">Open proxy</Link><button type="button" className="btn btn-primary" onClick={()=>download(filename,result.skill)}>Download SKILL.md</button></div>
  </div></div>
 </div></AppShell>;
 return <AppShell><div className="page narrow">
  <Link href="/" className="back">← All proxies</Link>
  <div className="hero"><h1>Add an upstream token</h1><p>Your agent gets its own key. It never sees this token.</p></div>
  <form className="card" onSubmit={submit}><div className="card-body">
   <div className="field"><label htmlFor="name">Connection name <span>Only you see it</span></label><input id="name" value={name} onChange={e=>setName(e.target.value)} placeholder="GitHub production" required maxLength={80}/></div>
   <div className="field"><label htmlFor="host">Upstream API host <span>Hostname only</span></label><input id="host" value={host} onChange={e=>setHost(e.target.value)} placeholder="api.github.com" required autoCapitalize="none" autoCorrect="off"/><p>The proxy can only send requests to this host.</p></div>
   <div className="field"><label htmlFor="value">API token</label><input id="value" type="password" value={value} onChange={e=>setValue(e.target.value)} placeholder="Paste your token" required autoComplete="off"/><p>Encrypted on the server. Give it only the permissions your agent needs.</p></div>
   {err?<p className="error-text" role="alert">{err}</p>:null}
   <div className="actions"><span className="muted" role="status">{busy?"Keep this tab open.":"You can pause or delete it any time."}</span><button className="btn btn-primary" disabled={busy}>{busy?"Creating…":"Create proxy"}</button></div>
  </div></form>
 </div></AppShell>;
}

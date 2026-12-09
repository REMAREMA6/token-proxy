"use client";
import {useState} from "react";
import Link from "next/link";
import {logoutNow} from "@/lib/client-auth";
import AppShell from "@/components/AppShell";

export default function NewTokenPage(){
 const [name,setName]=useState("");
 const [value,setValue]=useState("");
 const [busy,setBusy]=useState(false);
 const [err,setErr]=useState("");
 const [result,setResult]=useState(null);

 async function submit(e){
  e.preventDefault();
  setBusy(true);
  setErr("");
  try{
   const r=await fetch("/api/proxies",{
    method:"POST",
    headers:{"content-type":"application/json"},
    body:JSON.stringify({name,value})
   });
   const j=await r.json().catch(()=>({}));
   if(r.status===401){logoutNow();return;}
   if(!r.ok)throw new Error(j.error||"Could not add token.");
   setResult(j);
  }catch(e){
   setErr(e.message||"Network error");
   setBusy(false);
  }
 }

 if(result)return <AppShell><div className="page narrow">
  <div className="hero"><h1>Your token is <em>secure.</em></h1><p>{result.name} has been added as a proxy. The token is encrypted on the server.</p></div>
  <div className="card"><div className="card-body" style={{paddingTop:26}}>
   <div className="note">No agent key or SKILL.md was created. Create a service later to choose its allowed hosts and generate agent access.</div>
   <div className="actions"><Link href="/" className="btn">All proxies</Link><button type="button" className="btn btn-primary" onClick={()=>{setResult(null);setName("");setValue("");setBusy(false);}}>Add another token</button></div>
  </div></div>
 </div></AppShell>;

 return <AppShell><div className="page narrow">
  <Link href="/" className="back">← All proxies</Link>
  <div className="hero"><h1>Add an API token</h1><p>Save the token securely. You can connect it to one or more services later.</p></div>
  <form className="card" onSubmit={submit}><div className="card-body">
   <div className="field"><label htmlFor="name">Token name <span>Only you see it</span></label><input id="name" value={name} onChange={e=>setName(e.target.value)} placeholder="GitHub production" required maxLength={100}/></div>
   <div className="field"><label htmlFor="value">API token</label><input id="value" type="password" value={value} onChange={e=>setValue(e.target.value)} placeholder="Paste your token" required autoComplete="off"/><p>Encrypted on the server. Give it only the permissions you want it to have.</p></div>
   {err?<p className="error-text" role="alert">{err}</p>:null}
   <div className="actions"><span className="muted" role="status">{busy?"Keep this tab open.":"You can pause or delete it any time."}</span><button className="btn btn-primary" disabled={busy}>{busy?"Adding…":"Add token"}</button></div>
  </div></form>
 </div></AppShell>;
}

"use client";
import {useEffect, useState} from "react";
import Link from "next/link";
import AppShell from "@/components/AppShell";
import {GOOGLE_SCOPE_GROUPS} from "@/lib/google-scopes";

export default function ConnectGooglePage(){
 const [picked,setPicked]=useState({});
 const [error,setError]=useState("");
 const [connected,setConnected]=useState("");
 const [proxy,setProxy]=useState("");

 useEffect(()=>{
  const q=new URLSearchParams(window.location.search);
  setError(q.get("error")||"");
  setConnected(q.get("connected")||"");
  setProxy(q.get("proxy")||"");
 },[]);

 const chosen=Object.keys(picked).filter(s=>picked[s]);
 function toggle(scope){setPicked(p=>({...p,[scope]:!p[scope]}));}
 function go(e){
  e.preventDefault();
  if(!chosen.length){setError("Tick at least one permission.");return;}
  window.location.href="/api/connect/google/start?scopes="+encodeURIComponent(chosen.join(","));
 }

 if(connected)return <AppShell><div className="page narrow">
  <div className="hero"><h1>Google is <em>connected.</em></h1><p>{connected} is saved as the proxy “{proxy||"Google"}”. The token is encrypted on the server and agents never see it.</p></div>
  <div className="card"><div className="card-body" style={{paddingTop:26}}>
   <div className="note">Next, create a service that uses this proxy and list the Google hosts the agent may reach, for example www.googleapis.com, gmail.googleapis.com, sheets.googleapis.com, docs.googleapis.com, slides.googleapis.com, calendar-json.googleapis.com, tasks.googleapis.com, people.googleapis.com, forms.googleapis.com, youtube.googleapis.com.</div>
   <div className="actions"><Link href="/" className="btn">All proxies</Link><Link href="/services/new" className="btn btn-primary">Create a service</Link></div>
  </div></div>
 </div></AppShell>;

 return <AppShell><div className="page narrow">
  <Link href="/new" className="back">← Add a token</Link>
  <div className="hero"><h1>Connect <em>Google</em></h1><p>Choose what the connection may do. You then sign in on Google’s own page and approve. Nothing is stored until you approve there.</p></div>
  <form className="card" onSubmit={go}><div className="card-body">
   {GOOGLE_SCOPE_GROUPS.map(group=><div className="field" key={group.id}>
    <label>{group.label}</label>
    {group.scopes.map(s=><label key={s.scope} style={{display:"flex",gap:10,alignItems:"flex-start",fontWeight:400,margin:"6px 0"}}>
     <input type="checkbox" checked={Boolean(picked[s.scope])} onChange={()=>toggle(s.scope)} style={{marginTop:4}}/>
     <span>{s.label}</span>
    </label>)}
   </div>)}
   {error?<p className="error-text" role="alert">{error}</p>:null}
   <div className="actions"><span className="muted">{chosen.length} selected. Google may show an “unverified app” notice: this is your own app, so continue.</span><button className="btn btn-primary" disabled={!chosen.length}>Continue to Google</button></div>
  </div></form>
 </div></AppShell>;
}

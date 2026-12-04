"use client";
import {useState} from "react";
import Link from "next/link";
import {logoutNow} from "@/lib/client-auth";
import AppShell from "@/components/AppShell";
const STEPS=["Encrypting upstream credential…","Creating host-locked endpoint…","Generating agent access key…","Preparing SKILL.md…"];
function download(filename,text){const blob=new Blob([text],{type:"text/markdown"});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(url);}
export default function NewTokenPage(){
 const [name,setName]=useState("");const [value,setValue]=useState("");const [host,setHost]=useState("");const [busy,setBusy]=useState(false);const [step,setStep]=useState(0);const [err,setErr]=useState("");const [result,setResult]=useState(null);
 async function submit(e){e.preventDefault();setBusy(true);setErr("");setStep(0);const timer=setInterval(()=>setStep(s=>Math.min(s+1,STEPS.length-1)),850);try{const r=await fetch("/api/proxies",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({name,value,host})});const j=await r.json().catch(()=>({}));clearInterval(timer);if(r.status===401){logoutNow();return;}if(!r.ok)throw new Error(j.error||"Could not create proxy.");setStep(STEPS.length);setResult(j);}catch(e){clearInterval(timer);setErr(e.message||"Network error");setBusy(false);}}
 const filename=`${(name||"proxy").replace(/[^a-z0-9]+/gi,"-")}-SKILL.md`;
 if(result)return <AppShell section="proxies"><div className="page-wrap"><div className="page-heading"><div><div className="eyebrow">Setup complete</div><h1>Your proxy is ready</h1><p>Your upstream token is stored securely. The credential below is for your agent.</p></div></div><div className="panel form-panel"><div className="form-section"><div className="key-reveal"><div className="section-title">Agent access key</div><p className="section-help">This key is shown only once. Copy it or keep the downloaded skill file in a secure location.</p><div className="keybox"><code>{result.key}</code></div></div><div className="warning-box" style={{marginTop:14}}>Treat this file as a credential. Do not commit it to a public repository or share it in plain text.</div></div><div className="form-actions"><Link href="/" className="btn btn-quiet">← Back to overview</Link><div style={{display:"flex",gap:8,flexWrap:"wrap"}}><Link href={`/proxies/${result.id}`} className="btn">Open proxy</Link><button className="btn btn-primary" onClick={()=>download(filename,result.skill)}>↓ Download SKILL.md</button></div></div></div></div></AppShell>;
 return <AppShell section="proxies"><div className="page-wrap">
  <div className="page-heading"><div><div className="eyebrow">New integration / Step 1</div><h1>Add an upstream token</h1><p>Connect an API to your workspace without giving an AI agent access to the original credential.</p></div><Link href="/" className="btn btn-quiet">← Cancel</Link></div>
  <form className="panel form-panel" onSubmit={submit}>
   <div className="form-section"><div className="section-title">Connection details</div><p className="section-help">Give this credential a recognizable name and specify the upstream API host.</p>
    <div className="field"><label htmlFor="name">Connection name <span className="field-hint">Visible only in your workspace</span></label><input id="name" value={name} onChange={e=>setName(e.target.value)} placeholder="e.g. GitHub production" required maxLength={80}/></div>
    <div className="field"><label htmlFor="host">Upstream API host <span className="field-hint">Hostname only</span></label><input id="host" value={host} onChange={e=>setHost(e.target.value)} placeholder="api.github.com" required autoCapitalize="none" autoCorrect="off"/><p className="field-help">Requests through this proxy are locked to this host. Agents cannot redirect the proxy to another destination.</p></div>
   </div>
   <div className="form-section"><div className="section-title">Upstream credential</div><p className="section-help">Your original token is encrypted on the server and is never returned to the browser after creation.</p>
    <div className="field"><label htmlFor="value">API token</label><input id="value" type="password" value={value} onChange={e=>setValue(e.target.value)} placeholder="Paste your upstream API token" required autoComplete="off"/><p className="field-help">Use a least-privilege token. You can revoke it with its provider at any time.</p></div>
    <div className="info-callout"><span>◇</span><p><strong>Your token stays private</strong>Token Proxy encrypts the credential before storage. Your agent receives a separate proxy key and instructions file, never this original value.</p></div>
   </div>
   <div className="form-actions"><span className="small muted">You can pause or delete this proxy at any time.</span><button className="btn btn-primary" disabled={busy}>{busy?"Creating secure proxy…":"Create secure proxy →"}</button></div>
   {err?<div className="form-section"><p className="error-text" role="alert">{err}</p></div>:null}
   {busy?<div className="form-section"><div className="section-title">Preparing your integration</div><ul className="steps">{STEPS.map((s,i)=><li key={s} className={i<step?"done":i===step?"active":""}>{i<step?"✓ ":"○ "}{s}</li>)}</ul></div>:null}
  </form>
 </div></AppShell>;
}
"use client";
import {useState} from "react";
import Link from "next/link";
import {logoutNow} from "@/lib/client-auth";
import AppShell from "@/components/AppShell";
import GoogleConnect from "@/components/GoogleConnect";

export default function NewTokenPage(){
 const [name,setName]=useState("");
 const [value,setValue]=useState("");
 const [busy,setBusy]=useState(false);
 const [err,setErr]=useState("");
 const [result,setResult]=useState(null);
 // Oracle Cloud keys are two parts: the private key file (uploaded) and the
 // "Configuration file preview" text Oracle shows after adding the key (pasted).
 const [kind,setKind]=useState("token");
 const [pem,setPem]=useState("");
 const [pemName,setPemName]=useState("");
 const [config,setConfig]=useState("");
 // SSH keys: the private key file (for example the one Uppcoder downloads) is uploaded as is.
 const [sshKey,setSshKey]=useState("");
 const [sshName,setSshName]=useState("");

 function readPem(e){
  const file=e.target.files?.[0];
  setErr("");setPem("");setPemName("");
  if(!file)return;
  if(file.size>16*1024){setErr("That file is too large to be an Oracle private key.");return;}
  const reader=new FileReader();
  reader.onload=()=>{
   const text=String(reader.result||"");
   if(/-----BEGIN PUBLIC KEY-----/.test(text)){setErr("This is the public key. Upload the private key file instead.");return;}
   if(!/-----BEGIN (?:RSA |ENCRYPTED )?PRIVATE KEY-----/.test(text)){setErr("This file is not a private key (.pem).");return;}
   setPem(text);setPemName(file.name);
  };
  reader.onerror=()=>setErr("Could not read the file.");
  reader.readAsText(file);
 }
 function readSsh(e){
  const file=e.target.files?.[0];
  setErr("");setSshKey("");setSshName("");
  if(!file)return;
  if(file.size>16*1024){setErr("That file is too large to be an SSH private key.");return;}
  const reader=new FileReader();
  reader.onload=()=>{
   const text=String(reader.result||"");
   if(/^ssh-(?:ed25519|rsa) |^ecdsa-sha2-|-----BEGIN PUBLIC KEY-----/m.test(text)&&!/PRIVATE KEY-----/.test(text)){setErr("This is the public key. Upload the private key file instead.");return;}
   if(!/-----BEGIN OPENSSH PRIVATE KEY-----[\s\S]+-----END OPENSSH PRIVATE KEY-----/.test(text)){setErr("This file is not an OpenSSH private key (it should start with -----BEGIN OPENSSH PRIVATE KEY-----).");return;}
   setSshKey(text.replace(/\r\n/g,"\n").trim()+"\n");setSshName(file.name);
  };
  reader.onerror=()=>setErr("Could not read the file.");
  reader.readAsText(file);
 }
 function sshValue(){
  if(!sshKey)throw new Error("Upload your SSH private key file.");
  return sshKey;
 }
 function oracleValue(){
  if(!pem)throw new Error("Upload your Oracle private key file (.pem).");
  for(const field of ["user","fingerprint","tenancy","region"]){
   if(!new RegExp(field+"\\s*=").test(config))throw new Error("The configuration text is missing "+field+"=. Paste the whole Configuration file preview.");
  }
  return config.trim()+"\n\n"+pem.trim()+"\n";
 }

 async function submit(e){
  e.preventDefault();
  setBusy(true);
  setErr("");
  try{
   const tokenValue=kind==="oracle"?oracleValue():kind==="ssh"?sshValue():value;
   const r=await fetch("/api/proxies",{
    method:"POST",
    headers:{"content-type":"application/json"},
    body:JSON.stringify({name,value:tokenValue})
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
   <div className="actions"><Link href="/" className="btn">All proxies</Link><button type="button" className="btn btn-primary" onClick={()=>{setResult(null);setName("");setValue("");setPem("");setPemName("");setConfig("");setSshKey("");setSshName("");setBusy(false);}}>Add another token</button></div>
  </div></div>
 </div></AppShell>;

 return <AppShell><div className="page narrow">
  <Link href="/" className="back">← All proxies</Link>
  <div className="hero"><h1>Add an API token</h1><p>Save the token securely. You can connect it to one or more services later.</p></div>
  <p className="note">GitHub, Cloudflare, Vercel or Kilo? <Link className="link" href="/connections">Connect the account</Link> instead of pasting a token.</p>
  <GoogleConnect/>
  <form className="card" onSubmit={submit}><div className="card-body">
   <div className="field"><label htmlFor="name">Token name <span>Only you see it</span></label><input id="name" value={name} onChange={e=>setName(e.target.value)} placeholder="GitHub production" required maxLength={100}/></div>
   <div className="field"><label>Token type</label><div className="actions" style={{margin:0,justifyContent:"flex-start"}}>
    <button type="button" className={kind==="token"?"btn btn-primary":"btn"} aria-pressed={kind==="token"} onClick={()=>{setKind("token");setErr("");}}>API token</button>
    <button type="button" className={kind==="oracle"?"btn btn-primary":"btn"} aria-pressed={kind==="oracle"} onClick={()=>{setKind("oracle");setErr("");}}>Oracle Cloud key</button>
    <button type="button" className={kind==="ssh"?"btn btn-primary":"btn"} aria-pressed={kind==="ssh"} onClick={()=>{setKind("ssh");setErr("");}}>SSH key file</button>
   </div></div>
   {kind==="ssh"?<div className="field"><label htmlFor="ssh-key">SSH private key file</label><input id="ssh-key" type="file" onChange={readSsh}/><p>{sshName?"Ready: "+sshName:"The private key file, not the .pub file. It is encrypted on the server and never shown again."}</p></div>:kind==="token"?<div className="field"><label htmlFor="value">API token</label><input id="value" type="password" value={value} onChange={e=>setValue(e.target.value)} placeholder="Paste your token" required autoComplete="off"/><p>Encrypted on the server. Give it only the permissions you want it to have.</p></div>:<>
    <div className="field"><label htmlFor="oracle-pem">Private key file <span>.pem</span></label><input id="oracle-pem" type="file" accept=".pem,application/x-pem-file,text/plain" onChange={readPem}/><p>{pemName?"Ready: "+pemName:"The private key you downloaded when you added the API key in Oracle. Not the public key."}</p></div>
    <div className="field"><label htmlFor="oracle-config">Configuration file preview</label><textarea id="oracle-config" value={config} onChange={e=>setConfig(e.target.value)} rows={7} required spellCheck={false} autoComplete="off" placeholder={"[DEFAULT]\nuser=ocid1.user.oc1..\nfingerprint=aa:bb:…\ntenancy=ocid1.tenancy.oc1..\nregion=us-ashburn-1\nkey_file=<path to your private keyfile> # TODO"}/><p>Paste the text Oracle shows after you add the API key. Both parts are encrypted together on the server.</p></div>
   </>}
   {err?<p className="error-text" role="alert">{err}</p>:null}
   <div className="actions"><span className="muted" role="status">{busy?"Keep this tab open.":"You can pause or delete it any time."}</span><button className="btn btn-primary" disabled={busy}>{busy?"Adding…":"Add token"}</button></div>
  </div></form>
 </div></AppShell>;
}

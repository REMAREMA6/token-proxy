"use client";
import {useState} from "react";
export default function LoginPage(){
 const [mode,setMode]=useState("login");const [email,setEmail]=useState("");const [password,setPassword]=useState("");const [err,setErr]=useState("");const [busy,setBusy]=useState(false);
 async function submit(e){e.preventDefault();setBusy(true);setErr("");try{const r=await fetch(`/api/${mode}`,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({email,password})});const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.error||"Something went wrong.");window.location.href="/";}catch(e){setErr(e.message||"Network error");setBusy(false);}}
 return <main className="auth-page">
  <section className="auth-visual"><div className="logo"><i/>token proxy</div><div><h1 className="display">Your agents get access.<br/>Your token <em>stays here.</em></h1><p>Give an AI agent a proxy key instead of your real API token. Switch it off whenever you like.</p></div><p className="foot">Encrypted tokens · One host per proxy · Revocable keys</p></section>
  <section className="auth-main"><div className="auth-card">
   <div className="logo"><i/>token proxy</div>
   <h2>{mode==="login"?"Welcome back":"Create your account"}</h2>
   <p>{mode==="login"?"Sign in to manage your proxies.":"Your tokens are encrypted on the server."}</p>
   <div className="tabs"><button type="button" className={mode==="login"?"active":""} onClick={()=>{setMode("login");setErr("");}}>Log in</button><button type="button" className={mode==="signup"?"active":""} onClick={()=>{setMode("signup");setErr("");}}>Create account</button></div>
   <form onSubmit={submit}>
    <div className="field"><label htmlFor="email">Email address</label><input id="email" type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com" required/></div>
    <div className="field"><label htmlFor="password">Password</label><input id="password" type="password" autoComplete={mode==="signup"?"new-password":"current-password"} value={password} onChange={e=>setPassword(e.target.value)} placeholder="At least 8 characters" minLength={8} required/></div>
    {err?<div className="error-text" role="alert">{err}</div>:null}
    <button className="btn btn-primary" disabled={busy}>{busy?"Please wait…":mode==="login"?"Sign in":"Create secure account"}</button>
   </form>
  </div></section>
 </main>;
}

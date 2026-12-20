"use client";
import "./google-connect.css";
import {useEffect,useMemo,useRef,useState} from "react";
import {GOOGLE_APPS,isCustomScope} from "@/lib/google-scopes";

// "Connect Google": a button that opens two modals.
// Modal 1 lists Google apps (searchable). Modal 2 shows the permissions of each
// chosen app, one app at a time. A last step lets you paste a scope that is not
// in the list. Then the browser goes to Google once to sign in and approve.
export default function GoogleConnect(){
 const [open,setOpen]=useState(false);
 const [step,setStep]=useState("apps"); // "apps" | number (index in chosen apps) | "review"
 const [query,setQuery]=useState("");
 const [apps,setApps]=useState({});
 const [picked,setPicked]=useState({});
 const [custom,setCustom]=useState("");
 const searchRef=useRef(null);

 const chosenApps=useMemo(()=>GOOGLE_APPS.filter(a=>apps[a.id]),[apps]);
 const customLines=useMemo(()=>custom.split(/[\s,]+/).map(x=>x.trim()).filter(Boolean),[custom]);
 const badCustom=customLines.filter(x=>!isCustomScope(x));
 const listed=chosenApps.flatMap(a=>a.scopes.map(x=>x.scope)).filter(x=>picked[x]);
 const all=[...new Set([...listed,...customLines.filter(isCustomScope)])];

 const shown=useMemo(()=>{
  const q=query.trim().toLowerCase();
  if(!q)return GOOGLE_APPS;
  return GOOGLE_APPS.filter(a=>(a.label+" "+a.words+" "+a.id).toLowerCase().includes(q));
 },[query]);

 useEffect(()=>{
  if(!open)return;
  const onKey=e=>{if(e.key==="Escape")setOpen(false);};
  document.addEventListener("keydown",onKey);
  const before=document.body.style.overflow;
  document.body.style.overflow="hidden";
  return()=>{document.removeEventListener("keydown",onKey);document.body.style.overflow=before;};
 },[open]);
 useEffect(()=>{if(open&&step==="apps")searchRef.current?.focus();},[open,step]);

 function toggleApp(id){setApps(p=>({...p,[id]:!p[id]}));}
 function toggleScope(scope){setPicked(p=>({...p,[scope]:!p[scope]}));}
 function next(){
  if(step==="apps")setStep(chosenApps.length?0:"review");
  else if(typeof step==="number")setStep(step+1<chosenApps.length?step+1:"review");
 }
 function back(){
  if(step==="review")setStep(chosenApps.length?chosenApps.length-1:"apps");
  else if(typeof step==="number")setStep(step>0?step-1:"apps");
 }
 function selectAllApps(){setApps(p=>{const n={...p};shown.forEach(a=>{n[a.id]=true;});return n;});}
 function selectEverything(){
  setApps(Object.fromEntries(GOOGLE_APPS.map(a=>[a.id,true])));
  setPicked(Object.fromEntries(GOOGLE_APPS.flatMap(a=>a.scopes.map(x=>[x.scope,true]))));
 }
 function clearAll(){setApps({});setPicked({});}
 function setAppScopes(a,on){setPicked(p=>{const n={...p};a.scopes.forEach(x=>{n[x.scope]=on;});return n;});}
 function go(){
  if(!all.length||badCustom.length)return;
  // A form POST keeps a long list out of the web address.
  const form=document.createElement("form");
  form.method="POST";form.action="/api/connect/google/start";
  const input=document.createElement("input");
  input.type="hidden";input.name="scopes";input.value=all.join(" ");
  form.appendChild(input);document.body.appendChild(form);form.submit();
 }

 const app=typeof step==="number"?chosenApps[step]:null;

 return <>
  <div className="card" style={{marginBottom:18}}><div className="card-body" style={{display:"flex",gap:16,alignItems:"center",justifyContent:"space-between",flexWrap:"wrap"}}>
   <div style={{minWidth:200,flex:"1 1 260px"}}>
    <div style={{fontWeight:600}}>Use Google instead of pasting a token</div>
    <p className="muted" style={{fontSize:14,marginTop:4}}>Pick the Google apps you want, sign in on Google, and the account is saved here as a proxy.</p>
   </div>
   <button type="button" className="btn btn-primary" onClick={()=>{setStep("apps");setOpen(true);}}>Connect Google</button>
  </div></div>

  {open?<div className="gc-overlay" onMouseDown={e=>{if(e.target===e.currentTarget)setOpen(false);}}>
   <div className="gc-panel" role="dialog" aria-modal="true" aria-labelledby="gc-title">
    <div className="gc-head">
     <h2 id="gc-title">{step==="apps"?"Choose Google apps":step==="review"?"Review and add your own":app?app.label:""}</h2>
     <p className="muted" style={{fontSize:13,marginTop:4}}>
      {step==="apps"?"Search, then tick the apps this connection may use.":step==="review"?all.length+" permission"+(all.length===1?"":"s")+" selected.":"Step "+(step+1)+" of "+chosenApps.length+". Tick what this connection may do."}
     </p>
    </div>

    <div className="gc-body">
     {step==="apps"?<>
      <input ref={searchRef} className="gc-search" type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search Google apps, for example mail, sheets, cloud" aria-label="Search Google apps"/>
      <div style={{display:"flex",gap:8,flexWrap:"wrap",marginTop:10}}>
       <button type="button" className="btn" onClick={selectAllApps}>Select all apps{query.trim()?" shown":""}</button>
       <button type="button" className="btn" onClick={selectEverything}>Select everything</button>
       <button type="button" className="btn" onClick={clearAll}>Clear</button>
      </div>
      <p className="muted" style={{fontSize:12,margin:"6px 0 0"}}>“Select everything” ticks every app and every permission. You can still untick on the next screens.</p>
      <div style={{marginTop:8}}>
       {shown.map(a=><label key={a.id} className="gc-row">
        <input type="checkbox" checked={Boolean(apps[a.id])} onChange={()=>toggleApp(a.id)}/>
        <span style={{flex:1}}>{a.label}</span>
        <span className="muted" style={{fontSize:12}}>{a.scopes.length} permission{a.scopes.length===1?"":"s"}</span>
       </label>)}
       {!shown.length?<p className="muted" style={{padding:"14px 4px"}}>No app matches “{query}”. You can still add its permission yourself with “Add my own permission”.</p>:null}
      </div>
     </>:null}

     {app?<div>
      <div style={{display:"flex",gap:8,flexWrap:"wrap",marginBottom:6}}>
       <button type="button" className="btn" onClick={()=>setAppScopes(app,true)}>Select all</button>
       <button type="button" className="btn" onClick={()=>setAppScopes(app,false)}>Clear</button>
       <button type="button" className="btn" onClick={()=>setStep("review")}>Skip to review</button>
      </div>
      {app.scopes.map(x=><label key={x.scope} className="gc-row" style={{alignItems:"flex-start"}}>
       <input type="checkbox" checked={Boolean(picked[x.scope])} onChange={()=>toggleScope(x.scope)} style={{marginTop:2}}/>
       <span style={{flex:1}}>{x.label}<span className="muted" style={{display:"block",fontSize:11,overflowWrap:"anywhere",fontFamily:"var(--mono)"}}>{x.scope.replace("https://www.googleapis.com/auth/","")}</span></span>
      </label>)}
      {!app.scopes.some(x=>picked[x.scope])?<p className="muted" style={{fontSize:13,marginTop:12}}>Nothing ticked here, so this app will be skipped.</p>:null}
     </div>:null}

     {step==="review"?<div>
      {chosenApps.map(a=>{const n=a.scopes.filter(x=>picked[x.scope]).length;return <div key={a.id} className="gc-row" style={{cursor:"default"}}><span style={{flex:1}}>{a.label}</span><span className="muted" style={{fontSize:13}}>{n} ticked</span></div>;})}
      <label htmlFor="gc-custom" style={{display:"block",fontWeight:600,fontSize:14,marginTop:18}}>Add my own permission <span className="muted" style={{fontWeight:400}}>optional</span></label>
      <p className="muted" style={{fontSize:13,margin:"4px 0 8px"}}>For anything not listed. Paste the full address from Google’s scope list, one per line, for example https://www.googleapis.com/auth/analytics.readonly. The Google API must be switched on in your Google project.</p>
      <textarea id="gc-custom" value={custom} onChange={e=>setCustom(e.target.value)} rows={4} spellCheck={false} autoComplete="off" style={{width:"100%",padding:"10px 12px",border:"1px solid var(--line)",borderRadius:12,fontFamily:"var(--mono)",fontSize:13}} placeholder="https://www.googleapis.com/auth/…"/>
      {badCustom.length?<p className="error-text" role="alert" style={{marginTop:8}}>Not a valid scope address: {badCustom[0]}</p>:null}
      <p className="muted" style={{fontSize:13,marginTop:14}}>Next you sign in on Google’s own page. It may show an “unverified app” notice: this is your own app, so continue.</p>
     </div>:null}
    </div>

    <div className="gc-foot">
     <div style={{display:"flex",gap:10,alignItems:"center",flexWrap:"wrap"}}>
      <button type="button" className="btn" onClick={()=>setOpen(false)}>Cancel</button>
      {step==="apps"?<button type="button" className="btn" onClick={()=>setStep("review")}>Add my own permission</button>:<button type="button" className="btn" onClick={back}>Back</button>}
     </div>
     {step==="review"
      ?<button type="button" className="btn btn-primary" onClick={go} disabled={!all.length||Boolean(badCustom.length)}>Continue to Google</button>
      :<button type="button" className="btn btn-primary" onClick={next} disabled={step==="apps"&&!chosenApps.length}>{step==="apps"?"Next ("+chosenApps.length+")":"Next"}</button>}
    </div>
   </div>
  </div>:null}
 </>;
}

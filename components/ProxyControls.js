"use client";
import {useState} from "react";
import {useRouter} from "next/navigation";
import {logoutNow} from "@/lib/client-auth";
function download(filename,text){const blob=new Blob([text],{type:"text/markdown"});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(url);}
export default function ProxyControls({id,name,active}){
 const router=useRouter();const [isActive,setIsActive]=useState(active);const [busy,setBusy]=useState(false);const [newKey,setNewKey]=useState(null);const [skill,setSkill]=useState(null);const [error,setError]=useState("");
 async function toggle(){setBusy(true);setError("");const next=!isActive;try{const r=await fetch(`/api/proxies/${id}`,{method:"PATCH",headers:{"content-type":"application/json"},body:JSON.stringify({is_active:next})});if(r.status===401){logoutNow();return;}if(!r.ok)throw new Error("Could not update proxy status.");setIsActive(next);router.refresh();}catch(e){setError(e.message);}finally{setBusy(false);}}
 async function regenerate(){if(!confirm("Regenerate this proxy key? The old key stops working immediately."))return;setBusy(true);setError("");try{const r=await fetch(`/api/proxies/${id}/regenerate`,{method:"POST"});const j=await r.json().catch(()=>({}));if(r.status===401){logoutNow();return;}if(!r.ok)throw new Error(j.error||"Could not regenerate key.");setNewKey(j.key);setSkill(j.skill);router.refresh();}catch(e){setError(e.message);}finally{setBusy(false);}}
 async function remove(){if(!confirm("Delete this proxy and its stored token permanently? This cannot be undone."))return;setBusy(true);setError("");try{const r=await fetch(`/api/proxies/${id}`,{method:"DELETE"});if(r.status===401){logoutNow();return;}if(!r.ok)throw new Error("Could not delete proxy.");window.location.href="/";}catch(e){setError(e.message);setBusy(false);}}
 return <div style={{display:"grid",gap:15}}>
  <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:12}}><div><div className="small muted">ACCESS STATUS</div><div style={{marginTop:6}}><span className={"status-pill"+(isActive?"":" off")}><i/>{isActive?"Enabled":"Paused"}</span></div></div><button className="btn" onClick={toggle} disabled={busy}>{isActive?"Pause proxy":"Enable proxy"}</button></div>
  <div style={{borderTop:"1px solid var(--line-soft)",paddingTop:14}}><div style={{fontWeight:800,fontSize:11}}>Rotate proxy key</div><p className="muted small" style={{margin:"4px 0 10px"}}>Create a new agent credential and immediately revoke the previous key.</p>
   {newKey?<div className="key-reveal"><div className="warning-box">New key shown once. Download the updated SKILL.md and store it securely.</div><div className="keybox" style={{marginTop:10}}><code>{newKey}</code></div><button className="btn btn-primary" style={{marginTop:10}} onClick={()=>download(`${(name||"proxy").replace(/[^a-z0-9]+/gi,"-")}-SKILL.md`,skill||"")}>↓ Download SKILL.md</button></div>:<button className="btn" onClick={regenerate} disabled={busy}>↻ Regenerate key &amp; SKILL.md</button>}
  </div>
  <div style={{borderTop:"1px solid var(--line-soft)",paddingTop:14}}><div style={{fontWeight:800,fontSize:11,color:"var(--danger)"}}>Danger zone</div><p className="muted small" style={{margin:"4px 0 10px"}}>Permanently delete this proxy and its encrypted credential.</p><button className="btn btn-danger" onClick={remove} disabled={busy}>Delete proxy</button></div>
  {error?<p className="error-text" role="alert">{error}</p>:null}
 </div>;
}
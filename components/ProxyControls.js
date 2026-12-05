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
 return <div>
  <div className="control"><div><strong>{isActive?"Switched on":"Paused"}</strong><p>{isActive?"Agents with the key can make requests.":"All requests are refused."}</p></div><button type="button" className="switch" role="switch" aria-checked={isActive} aria-label="Proxy access" onClick={toggle} disabled={busy}><i/>{isActive?"On":"Off"}</button></div>
  <div className="control"><div><strong>Replace the proxy key</strong><p>The old key stops working immediately.</p></div><button type="button" className="btn" onClick={regenerate} disabled={busy}>Regenerate key</button></div>
  {newKey?<div><div className="note">New key, shown once. Download the new SKILL.md and keep it safe.</div><div className="copyline"><code>{newKey}</code><button type="button" className="btn" onClick={()=>download(`${(name||"proxy").replace(/[^a-z0-9]+/gi,"-")}-SKILL.md`,skill||"")}>Download SKILL.md</button></div></div>:null}
  <div className="control"><div><strong>Delete this proxy</strong><p>Removes it and its stored token for good.</p></div><button type="button" className="btn btn-danger" onClick={remove} disabled={busy}>Delete proxy</button></div>
  {error?<p className="error-text" role="alert">{error}</p>:null}
 </div>;
}

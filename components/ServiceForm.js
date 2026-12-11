"use client";
import {useState} from "react";
import {useRouter} from "next/navigation";
import Link from "next/link";
import {logoutNow} from "@/lib/client-auth";
export default function ServiceForm({proxies,service=null,type="direct",template="custom"}){
 const router=useRouter(),isGitHub=template==="github",isSanity=template==="sanity",isCloudflare=template==="cloudflare";
 const isBuiltIn=isGitHub||isSanity||isCloudflare;
 const [name,setName]=useState(service?.name||(isGitHub?"GitHub automation":isSanity?"Sanity automation":isCloudflare?"Cloudflare automation":""));
 const [proxyId,setProxyId]=useState(service?.proxy_id||proxies[0]?.id||"");
 const [hosts,setHosts]=useState((service?.hosts||(isGitHub?["api.github.com"]:isCloudflare?["api.cloudflare.com"]:[])).join("\n"));
 const [projectId,setProjectId]=useState(service?.hosts?.find(host=>host.endsWith(".api.sanity.io")&&host!=="api.sanity.io")?.split(".")[0]||"");
 const [instructions,setInstructions]=useState(service?.user_instructions||"");
 const [extra,setExtra]=useState(service?.extra_info||"");
 const [busy,setBusy]=useState(false),[error,setError]=useState("");
 async function submit(event){event.preventDefault();setBusy(true);setError("");
  const hostList=hosts.split(/[\n,]+/).map(host=>host.trim()).filter(Boolean);
  const payload=service?{name,hosts:hostList,user_instructions:instructions,extra_info:extra}:isGitHub?{proxy_id:proxyId,type:"automation",template}:{proxy_id:proxyId,type:"automation",template,...(isSanity?{project_id:projectId.trim().toLowerCase()}:{}) ,...(isBuiltIn?{}:{name,hosts:hostList,user_instructions:instructions,extra_info:extra})};
  try{const response=await fetch(service?`/api/services/${service.id}`:"/api/services",{method:service?"PATCH":"POST",headers:{"content-type":"application/json"},body:JSON.stringify(payload)});
   const result=await response.json().catch(()=>({}));if(response.status===401){logoutNow();return;}if(!response.ok)throw new Error(result.error||"Could not save service.");
   router.push(service?`/services/${service.id}`:"/services");router.refresh();
  }catch(err){setError(err.message||"Network error.");}finally{setBusy(false);}
 }
 if(!service&&!proxies.length)return <div className="card empty"><h3>Add a token first</h3><p>A service uses a proxy to access an API. Your existing token remains separate.</p><Link className="btn btn-primary" href="/new">Add a proxy</Link></div>;
 return <form className="card" onSubmit={submit}><div className="card-body">
  {!isBuiltIn?<div className="field"><label htmlFor="service-name">Service name</label><input id="service-name" value={name} onChange={e=>setName(e.target.value)} maxLength={100} required placeholder={type==="automation"?"My automation service":"My API service"}/></div>:<div className="field"><label>Built-in service</label><p>{isGitHub?"GitHub":isSanity?"Sanity":"Cloudflare"} automation is a fixed product template. Its name, instructions and provider hosts cannot be changed.</p></div>}
  {!service?<div className="field"><label htmlFor="service-proxy">Token / proxy</label><select id="service-proxy" value={proxyId} onChange={e=>setProxyId(e.target.value)} required>{proxies.map(proxy=><option key={proxy.id} value={proxy.id}>{proxy.name}{proxy.is_active?"":" (paused)"}</option>)}</select></div>:<div className="field"><label>Connected proxy</label><p>{service.proxy_name} · this connection cannot be changed after creation.</p></div>}
  {isGitHub?<div className="field"><label>Allowed host</label><p><code>api.github.com</code> · fixed and enforced by the service.</p></div>:isCloudflare?<div className="field"><label>Allowed host</label><p><code>api.cloudflare.com</code> · fixed and enforced by the service.</p></div>:isSanity?<><div className="field"><label htmlFor="sanity-project-id">Sanity project ID</label><input id="sanity-project-id" value={projectId} onChange={e=>setProjectId(e.target.value.toLowerCase())} minLength={8} maxLength={8} pattern="[a-zA-Z0-9]{8}" required placeholder="8-character project ID"/><p>The service allows <code>api.sanity.io</code> and this project&apos;s exact API host.</p></div></>:<div className="field"><label htmlFor="service-hosts">Allowed hosts <span>One hostname per line</span></label><textarea id="service-hosts" value={hosts} onChange={e=>setHosts(e.target.value)} rows={4} required placeholder={"api.example.com\nuploads.example.com"}/><p>Only these exact hostnames can be reached through this service. You can change them later.</p></div>}
  {!isBuiltIn?<><div className="field"><label htmlFor="service-instructions">User instructions <span>Optional</span></label><textarea id="service-instructions" value={instructions} onChange={e=>setInstructions(e.target.value)} rows={5} maxLength={12000} placeholder="Tell the agent how you want it to use this token."/></div>
  <div className="field"><label htmlFor="service-extra">Additional information <span>Optional</span></label><textarea id="service-extra" value={extra} onChange={e=>setExtra(e.target.value)} rows={4} maxLength={12000} placeholder="Addresses, identifiers or other context the agent needs."/></div></>:null}
  {error?<p className="error-text" role="alert">{error}</p>:null}
  <div className="actions"><Link className="btn" href={service?`/services/${service.id}`:"/services"}>Cancel</Link><button className="btn btn-primary" disabled={busy||!proxyId||(isSanity&&!/^[a-z0-9]{8}$/i.test(projectId.trim()))}>{busy?"Saving…":service?"Save changes":"Create service"}</button></div>
 </div></form>;
}

"use client";
import {useState} from "react";
import {useRouter} from "next/navigation";
import Link from "next/link";
import {logoutNow} from "@/lib/client-auth";
import {getBuiltInAutomationTemplate,isAiProviderAutomationTemplate} from "@/lib/automation-templates";
export default function ServiceForm({proxies,service=null,type="direct",template="custom"}){
 const router=useRouter(),config=getBuiltInAutomationTemplate(template),isGitHub=template==="github",isSanity=template==="sanity",isCloudflare=template==="cloudflare",isOracle=template==="oracle",isSsh=template==="ssh",isGoogle=template==="google",isAiProvider=isAiProviderAutomationTemplate(template);
 const isBuiltIn=Boolean(config);
 const [name,setName]=useState(service?.name||config?.name||"");
 const [proxyId,setProxyId]=useState(service?.proxy_id||proxies[0]?.id||"");
 const [hosts,setHosts]=useState((service?.hosts||(isGitHub||isCloudflare||isAiProvider?[config.host]:[])).join("\n"));
 const [instructions,setInstructions]=useState(service?.user_instructions||"");
 const [extra,setExtra]=useState(service?.extra_info||"");
 const [busy,setBusy]=useState(false),[error,setError]=useState("");
 async function submit(event){event.preventDefault();setBusy(true);setError("");
  const hostList=hosts.split(/[\n,]+/).map(host=>host.trim()).filter(Boolean);
  const payload=service?{name,hosts:hostList,user_instructions:instructions,extra_info:extra}:(isBuiltIn&&!isSsh)?{proxy_id:proxyId,type:"automation",template}:{proxy_id:proxyId,type:"automation",template,...(isSsh?{name,hosts:hostList}:{name,hosts:hostList,user_instructions:instructions,extra_info:extra})};
  try{const response=await fetch(service?`/api/services/${service.id}`:"/api/services",{method:service?"PATCH":"POST",headers:{"content-type":"application/json"},body:JSON.stringify(payload)});
   const result=await response.json().catch(()=>({}));if(response.status===401){logoutNow();return;}if(!response.ok)throw new Error(result.error||"Could not save service.");
   router.push(service?`/services/${service.id}`:"/services");router.refresh();
  }catch(err){setError(err.message||"Network error.");}finally{setBusy(false);}
 }
 if(!service&&!proxies.length)return <div className="card empty"><h3>Add a token first</h3><p>A service uses a proxy to access an API. Your existing token remains separate.</p><Link className="btn btn-primary" href="/new">Add a proxy</Link></div>;
 return <form className="card" onSubmit={submit}><div className="card-body">
  {!isBuiltIn||isSsh?<div className="field"><label htmlFor="service-name">Service name</label><input id="service-name" value={name} onChange={e=>setName(e.target.value)} maxLength={100} required placeholder={type==="automation"?"My automation service":"My API service"}/></div>:<div className="field"><label>Built-in service</label><p>{config.label} automation is a fixed product template. Its name, instructions and provider hosts cannot be changed.</p></div>}
  {!service?<div className="field"><label htmlFor="service-proxy">Token / proxy</label><select id="service-proxy" value={proxyId} onChange={e=>setProxyId(e.target.value)} required>{proxies.map(proxy=><option key={proxy.id} value={proxy.id}>{proxy.name}{proxy.is_active?"":" (paused)"}</option>)}</select></div>:<div className="field"><label>Connected proxy</label><p>{service.proxy_name} · this connection cannot be changed after creation.</p></div>}
  {isGoogle?<div className="field"><label>Allowed hosts</label><p>Set from the Google apps you ticked in Connect Google · fixed and enforced by the service. Choose a token named “Google - …” (saved with Connect Google). The instructions file lists only the apps and permissions that connection holds.</p></div>:isAiProvider?<div className="field"><label>Allowed host</label><p><code>{config.host}</code> · fixed and enforced by the service. The proxy adds the saved key as <code>{template==="gemini"?"x-goog-api-key":"Authorization: Bearer"}</code> only when calling this host.</p></div>:isGitHub?<div className="field"><label>Allowed host</label><p><code>api.github.com</code> · fixed and enforced by the service.</p></div>:isCloudflare?<div className="field"><label>Allowed host</label><p><code>api.cloudflare.com</code> · fixed and enforced by the service.</p></div>:isOracle?<div className="field"><label>Allowed hosts</label><p>Oracle Cloud regional endpoints matching <code>*.oraclecloud.com</code> · fixed and enforced by the service. The saved token must hold the API key config preview (user, fingerprint, tenancy, region) followed by the private key.</p></div>:isSsh?<div className="field"><label htmlFor="service-hosts">SSH host <span>One hostname</span></label><input id="service-hosts" value={hosts} onChange={e=>setHosts(e.target.value)} required placeholder="ssh.example.com"/><p>The agent can run commands only on this host. The saved token must be an SSH key file. The user name and port are given in each request.</p></div>:isSanity?<div className="field"><label>Allowed hosts</label><p><code>api.sanity.io</code> plus valid project API hosts matching <code>&lt;project-id&gt;.api.sanity.io</code>. The saved account-level token determines which projects are accessible.</p></div>:<div className="field"><label htmlFor="service-hosts">Allowed hosts <span>One hostname per line</span></label><textarea id="service-hosts" value={hosts} onChange={e=>setHosts(e.target.value)} rows={4} required placeholder={"api.example.com\nuploads.example.com"}/><p>Only these exact hostnames can be reached through this service. You can change them later.</p></div>}
  {!isBuiltIn?<><div className="field"><label htmlFor="service-instructions">User instructions <span>Optional</span></label><textarea id="service-instructions" value={instructions} onChange={e=>setInstructions(e.target.value)} rows={5} maxLength={12000} placeholder="Tell the agent how you want it to use this token."/></div>
  <div className="field"><label htmlFor="service-extra">Additional information <span>Optional</span></label><textarea id="service-extra" value={extra} onChange={e=>setExtra(e.target.value)} rows={4} maxLength={12000} placeholder="Addresses, identifiers or other context the agent needs."/></div></>:null}
  {error?<p className="error-text" role="alert">{error}</p>:null}
  <div className="actions"><Link className="btn" href={service?`/services/${service.id}`:"/services"}>Cancel</Link><button className="btn btn-primary" disabled={busy||!proxyId}>{busy?"Saving…":service?"Save changes":"Create service"}</button></div>
 </div></form>;
}

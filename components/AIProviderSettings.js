"use client";
import { useEffect,useState } from "react";
const defaults={
 openai:["gpt-4o-mini","https://api.openai.com/v1/chat/completions"],
 anthropic:["claude-3-5-haiku-latest",""],
 gemini:["gemini-2.0-flash",""],
 openrouter:["openai/gpt-4o-mini","https://openrouter.ai/api/v1/chat/completions"],
 kilo:["meta/muse-ember-1.1:free","https://ai-gateway.kilo.ai/api/v1/chat/completions"],
 "openai-compatible":["",""]
};
export default function AIProviderSettings(){
 const [provider,setProvider]=useState("openai"),[model,setModel]=useState(defaults.openai[0]),[endpoint,setEndpoint]=useState(""),[apiKey,setApiKey]=useState("");
 const [configured,setConfigured]=useState(false),[saved,setSaved]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 useEffect(()=>{fetch("/api/ai-provider",{cache:"no-store"}).then(r=>r.json()).then(d=>{if(d.configured){setProvider(d.provider);setModel(d.model);setEndpoint(d.endpoint||"");setConfigured(true);}}).catch(()=>setMessage("Could not load provider settings."));},[]);
 function changeProvider(v){setProvider(v);setModel(defaults[v][0]);setEndpoint(v==="openai-compatible"?"":defaults[v][1]);setApiKey("");setSaved(false);}
 async function save(e){e.preventDefault();setBusy(true);setMessage("");try{const r=await fetch("/api/ai-provider",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({provider,model,endpoint:provider==="openai-compatible"?endpoint:undefined,apiKey})});const d=await r.json();if(!r.ok)throw Error(d.error);setConfigured(true);setSaved(true);setApiKey("");setMessage("Provider settings saved. The key is not displayed again.");}catch(e){setMessage(e.message||"Could not save settings.");}finally{setBusy(false);}}
 async function test(){setBusy(true);setMessage("");try{const r=await fetch("/api/ai-provider",{method:"POST"});const d=await r.json();if(!r.ok)throw Error(d.error);setMessage(d.ok?"Connection test passed.":"The provider responded, but the expected test text was not returned.");}catch(e){setMessage(e.message||"Connection test failed.");}finally{setBusy(false);}}
 async function remove(){if(!confirm("Remove your saved AI provider and key?"))return;setBusy(true);try{const r=await fetch("/api/ai-provider",{method:"DELETE"});if(!r.ok)throw Error("Could not remove settings.");setConfigured(false);setSaved(false);setApiKey("");setMessage("Provider settings removed.");}catch(e){setMessage(e.message);}finally{setBusy(false);}}
 return <section className="card"><form className="card-body" onSubmit={save}>
  <div className="field"><label htmlFor="ai-provider">Provider</label><select id="ai-provider" value={provider} onChange={e=>changeProvider(e.target.value)}>{[["openai","OpenAI"],["anthropic","Anthropic"],["gemini","Google Gemini"],["openrouter","OpenRouter"],["kilo","Kilo"],["openai-compatible","Custom OpenAI-compatible"]].map(([v,l])=><option value={v} key={v}>{l}</option>)}</select></div>
  <div className="field"><label htmlFor="ai-model">Model</label><input id="ai-model" value={model} onChange={e=>setModel(e.target.value)} required maxLength={160}/></div>
  {provider==="openai-compatible"?<div className="field"><label htmlFor="ai-endpoint">HTTPS chat completions endpoint</label><input id="ai-endpoint" type="url" value={endpoint} onChange={e=>setEndpoint(e.target.value)} placeholder="https://your-provider.example/v1/chat/completions" required/><p>Public HTTPS only. Private and local network destinations are blocked.</p></div>:null}
  <div className="field"><label htmlFor="ai-key">API key <span>{configured?"Enter a new key only to replace the saved one.":"Required"}</span></label><input id="ai-key" type="password" autoComplete="new-password" value={apiKey} onChange={e=>setApiKey(e.target.value)} required={!configured} placeholder={configured?"Saved securely · leave blank only if not replacing": "Paste your provider API key"}/></div>
  <div className="actions"><button className="btn btn-primary" disabled={busy||!apiKey.trim()} type="submit">{busy?"Saving…":"Save provider"}</button>{configured?<><button className="btn" type="button" disabled={busy} onClick={test}>Test connection</button><button className="btn" type="button" disabled={busy} onClick={remove}>Remove</button></>:null}</div>
  {message?<p role="status" className="error-text">{message}</p>:null}
  <p className="muted" style={{marginTop:18,fontSize:13}}>Your AI key is encrypted at rest with the app's master encryption key. It is never returned to this page, included in workspace context, or written to application logs.</p>
 </form></section>;
}

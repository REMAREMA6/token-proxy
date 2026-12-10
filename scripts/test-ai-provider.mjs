import assert from "node:assert/strict";
import { callProvider, validateEndpoint } from "../lib/ai-provider.js";
import { sealUserSecret, openUserSecret } from "../lib/crypto.js";

assert.equal(process.env.CI,"true","Provider tests may run only in CI");
const users=[["alice","synthetic-alice-key"],["bob","synthetic-bob-key"]];
for(const [id,key] of users){
 const sealed=sealUserSecret(key,id);
 assert.equal(openUserSecret({ciphertext:sealed.ciphertext,nonce:sealed.nonce,authTag:sealed.authTag,encryptedDek:sealed.encryptedDek},id),key);
 assert.throws(()=>openUserSecret({ciphertext:sealed.ciphertext,nonce:sealed.nonce,authTag:sealed.authTag,encryptedDek:sealed.encryptedDek},users.find(x=>x[0]!==id)[0]));
}
// Custom endpoint safety: only literal addresses are used here, so no network lookup is needed.
for(const bad of [
 "not a url","http://8.8.8.8/v1","https://localhost/v1","https://127.0.0.1/v1","https://10.0.0.5/v1",
 "https://172.16.0.1/v1","https://192.168.1.1/v1","https://169.254.169.254/latest/meta-data","https://100.64.0.1/v1",
 "https://0.0.0.0/v1","https://[::1]/v1","https://user:pw@8.8.8.8/v1","https://8.8.8.8/v1?key=1","https://8.8.8.8/v1#x",
 "https://db.internal/v1","https://printer.local/v1","https://app.localhost/v1"]) {
 await assert.rejects(()=>validateEndpoint(bad),Error,`endpoint must be rejected: ${bad}`);
}
assert.equal(await validateEndpoint("https://8.8.8.8/v1/chat/completions"),"https://8.8.8.8/v1/chat/completions");
console.log("PASS: custom endpoint check rejects http, local/private/link-local addresses, credentials, query strings, fragments and internal names.");
const originalFetch=globalThis.fetch;
const observed=[];
globalThis.fetch=async (url,options)=>{
 observed.push({url:String(url),authorization:options.headers.authorization,body:JSON.parse(options.body)});
 const payload=String(url).includes("anthropic.com")?{content:[{type:"text",text:"PROVIDER_CONNECTION_OK"}]}:String(url).includes("generativelanguage.googleapis.com")?{candidates:[{content:{parts:[{text:"PROVIDER_CONNECTION_OK"}]}}]}:{choices:[{message:{content:"PROVIDER_CONNECTION_OK"}}]};
 return new Response(JSON.stringify(payload),{status:200,headers:{"content-type":"application/json"}});
};
try {
 for(const provider of ["openai","openrouter","kilo","openai-compatible"]){
  const endpoint=provider==="openai-compatible"?"https://api.openai.com/v1/chat/completions":undefined;
  const answer=await callProvider({provider,endpoint,model:"test-model",apiKey:"synthetic-"+provider,messages:[{role:"user",content:"test"}]});
  assert.equal(answer,"PROVIDER_CONNECTION_OK");
  assert.equal(observed.at(-1).authorization,"Bearer synthetic-"+provider);
  assert.equal(observed.at(-1).body.model,"test-model");
 }
 const anthropic=await callProvider({provider:"anthropic",model:"claude-test",apiKey:"synthetic-anthropic",messages:[{role:"system",content:"system"},{role:"user",content:"test"}]});
 assert.equal(anthropic,"PROVIDER_CONNECTION_OK");
 assert.equal(observed.at(-1).authorization,undefined);
 assert.equal(observed.at(-1).url,"https://api.anthropic.com/v1/messages");
 const gemini=await callProvider({provider:"gemini",model:"gemini-test",apiKey:"synthetic-gemini",messages:[{role:"user",content:"test"}]});
 assert.equal(gemini,"PROVIDER_CONNECTION_OK");
} finally { globalThis.fetch=originalFetch; }
console.log("PASS: synthetic per-user encryption isolation and mocked OpenAI, Anthropic, Gemini, OpenRouter, Kilo and compatible adapters.");

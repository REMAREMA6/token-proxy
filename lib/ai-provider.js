import { lookup } from "node:dns/promises";
import net from "node:net";

const PROVIDERS = {
  openai: { endpoint: "https://api.openai.com/v1/chat/completions", model: "gpt-4o-mini" },
  anthropic: { endpoint: "https://api.anthropic.com/v1/messages", model: "claude-3-5-haiku-latest" },
  gemini: { endpoint: "https://generativelanguage.googleapis.com/v1beta/models", model: "gemini-2.0-flash" },
  openrouter: { endpoint: "https://openrouter.ai/api/v1/chat/completions", model: "openai/gpt-4o-mini" },
  kilo: { endpoint: "https://ai-gateway.kilo.ai/api/v1/chat/completions", model: "meta/muse-ember-1.1:free" },
};

function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a,b] = ip.split(".").map(Number);
    return a===0 || a===10 || a===127 || a>=224 || (a===169&&b===254) ||
      (a===172&&b>=16&&b<=31) || (a===192&&(b===0||b===2||b===168)) ||
      (a===198&&(b===18||b===19||b===51)) || (a===203&&b===0) || (a===100&&b>=64&&b<=127);
  }
  if (net.isIPv6(ip)) {
    const v=ip.toLowerCase();
    return v==="::" || v==="::1" || v.startsWith("fc") || v.startsWith("fd") ||
      /^fe[89ab]/.test(v) || v.startsWith("::ffff:") || !/^[23]/.test(v) || v.startsWith("2001:db8:");
  }
  return true;
}

export async function validateEndpoint(raw) {
  let url;
  try { url = new URL(raw); } catch { throw new Error("Enter a valid HTTPS endpoint URL."); }
  if (url.protocol !== "https:" || url.username || url.password || url.hash || url.search ||
      url.hostname === "localhost" || url.hostname.endsWith(".localhost") ||
      url.hostname.endsWith(".local") || url.hostname.endsWith(".internal")) {
    throw new Error("Custom endpoints must use a public HTTPS URL without credentials, query strings or fragments.");
  }
  if (net.isIP(url.hostname)) {
    if (isPrivateIp(url.hostname)) throw new Error("Private and local network endpoints are not allowed.");
  } else {
    let records;
    try { records = await lookup(url.hostname, { all: true, verbatim: true }); }
    catch { throw new Error("The custom endpoint hostname could not be resolved."); }
    if (!records.length || records.some((record) => isPrivateIp(record.address))) {
      throw new Error("Custom endpoints must resolve only to public IP addresses.");
    }
  }
  return url.toString().replace(/\/$/, "");
}

export function providerDefaults(provider) { return PROVIDERS[provider] || null; }

export async function callProvider({ provider, endpoint, model, apiKey, messages, maxTokens=512 }) {
  const controller = AbortSignal.timeout(150_000);
  let url, headers, body;
  if (provider === "anthropic") {
    url = PROVIDERS.anthropic.endpoint;
    headers = { "x-api-key": apiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" };
    body = { model, max_tokens: maxTokens, system: messages.find(m=>m.role==="system")?.content,
      messages: messages.filter(m=>m.role!=="system").map(m=>({role:m.role,content:m.content})) };
  } else if (provider === "gemini") {
    url = `${PROVIDERS.gemini.endpoint}/${encodeURIComponent(model)}:generateContent`;
    headers = { "x-goog-api-key": apiKey, "content-type": "application/json" };
    body = { contents: messages.filter(m=>m.role!=="system").map(m=>({role:m.role==="assistant"?"model":"user",parts:[{text:m.content}]})),
      systemInstruction: { parts: [{ text: messages.find(m=>m.role==="system")?.content || "" }] },
      generationConfig: { maxOutputTokens: maxTokens } };
  } else {
    url = provider === "openai-compatible" ? endpoint : PROVIDERS[provider]?.endpoint;
    headers = { authorization: `Bearer ${apiKey}`, "content-type": "application/json" };
    body = { model, messages, max_tokens: maxTokens, stream: false };
  }
  if (!url) throw new Error("Unsupported AI provider.");
  if (provider === "openai-compatible") await validateEndpoint(url);
  const response = await fetch(url, { method:"POST", headers, body:JSON.stringify(body), signal:controller,
    cache:"no-store", redirect:"error" });
  if (!response.ok) throw new Error(`Provider returned HTTP ${response.status}.`);
  const declaredSize=Number(response.headers.get("content-length")||0);
  if(declaredSize>1_000_000) throw new Error("Provider response exceeded the size limit.");
  const responseText=await response.text();
  if(responseText.length>1_000_000) throw new Error("Provider response exceeded the size limit.");
  const data=JSON.parse(responseText);
  let answer = "";
  if (provider === "anthropic") answer = (data.content||[]).filter(x=>x.type==="text").map(x=>x.text).join("\n");
  else if (provider === "gemini") answer = data.candidates?.[0]?.content?.parts?.map(x=>x.text||"").join("\n") || "";
  else {
    const content=data.choices?.[0]?.message?.content;
    answer=typeof content==="string" ? content : Array.isArray(content) ? content.filter(x=>x.type==="text").map(x=>x.text).join("\n") : "";
  }
  if (!answer.trim()) throw new Error("Provider returned no assistant text.");
  return answer.trim().slice(0,1800);
}

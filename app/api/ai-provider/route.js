import { currentUser, clearSessionCookie } from "@/lib/auth";
import { sql } from "@/lib/db";
import { sealUserSecret, openUserSecret, hex } from "@/lib/crypto";
import { providerDefaults, validateEndpoint, callProvider } from "@/lib/ai-provider";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const allowed = new Set(["openai","anthropic","gemini","openrouter","kilo","openai-compatible"]);
const noStore = { "Cache-Control": "no-store" };
async function owner() { const id=await currentUser(); if(!id) await clearSessionCookie(); return id; }
async function configFor(uid) {
  const [row]=await sql`SELECT provider,model,endpoint,ciphertext,nonce,auth_tag AS "authTag",encrypted_dek AS "encryptedDek" FROM user_ai_providers WHERE user_id=${uid}`;
  return row || null;
}
function safe(row) { return row ? { provider:row.provider,model:row.model,endpoint:row.endpoint,configured:true } : {configured:false}; }

export async function GET() {
  const uid=await owner(); if(!uid) return Response.json({error:"Session expired. Please log in again."},{status:401,headers:noStore});
  return Response.json(safe(await configFor(uid)),{headers:noStore});
}
export async function PUT(req) {
  const uid=await owner(); if(!uid) return Response.json({error:"Session expired. Please log in again."},{status:401,headers:noStore});
  let b; try { b=await req.json(); } catch { return Response.json({error:"Send valid JSON."},{status:400,headers:noStore}); }
  if(!b || typeof b!=="object" || Array.isArray(b) || Object.keys(b).some(k=>!["provider","model","endpoint","apiKey"].includes(k)))
    return Response.json({error:"Unexpected settings field."},{status:400,headers:noStore});
  const provider=String(b.provider||"");
  const model=String(b.model||"").trim();
  const apiKey=typeof b.apiKey==="string"?b.apiKey.trim():"";
  if(!allowed.has(provider) || !model || model.length>160 || !apiKey || apiKey.length>4096)
    return Response.json({error:"Choose a supported provider and enter its model and API key."},{status:400,headers:noStore});
  let endpoint=null;
  if(provider==="openai-compatible") {
    try { endpoint=await validateEndpoint(String(b.endpoint||"")); }
    catch(e) { return Response.json({error:e.message},{status:400,headers:noStore}); }
  } else if(b.endpoint) return Response.json({error:"Only custom OpenAI-compatible providers accept a custom endpoint."},{status:400,headers:noStore});
  const sealed=sealUserSecret(apiKey,uid);
  await sql`INSERT INTO user_ai_providers(user_id,provider,model,endpoint,ciphertext,nonce,auth_tag,encrypted_dek,key_version,updated_at)
    VALUES(${uid},${provider},${model},${endpoint},${hex(sealed.ciphertext)}::bytea,${hex(sealed.nonce)}::bytea,${hex(sealed.authTag)}::bytea,${hex(sealed.encryptedDek)}::bytea,1,now())
    ON CONFLICT(user_id) DO UPDATE SET provider=EXCLUDED.provider,model=EXCLUDED.model,endpoint=EXCLUDED.endpoint,
    ciphertext=EXCLUDED.ciphertext,nonce=EXCLUDED.nonce,auth_tag=EXCLUDED.auth_tag,encrypted_dek=EXCLUDED.encrypted_dek,key_version=1,updated_at=now()`;
  return Response.json({configured:true,provider,model,endpoint},{status:200,headers:noStore});
}
export async function DELETE() {
  const uid=await owner(); if(!uid) return Response.json({error:"Session expired. Please log in again."},{status:401,headers:noStore});
  await sql`DELETE FROM user_ai_providers WHERE user_id=${uid}`;
  return Response.json({configured:false},{headers:noStore});
}
export async function POST(req) {
  const uid=await owner(); if(!uid) return Response.json({error:"Session expired. Please log in again."},{status:401,headers:noStore});
  const row=await configFor(uid); if(!row) return Response.json({error:"Save your provider settings first."},{status:400,headers:noStore});
  let apiKey; try { apiKey=openUserSecret(row,uid); } catch { return Response.json({error:"Could not decrypt this provider key. Save it again."},{status:500,headers:noStore}); }
  try {
    const reply=await callProvider({provider:row.provider,endpoint:row.endpoint,model:row.model,apiKey,
      messages:[{role:"user",content:"Reply with exactly: PROVIDER_CONNECTION_OK"}],maxTokens:32});
    return Response.json({ok:reply.includes("PROVIDER_CONNECTION_OK")},{headers:noStore});
  } catch {
    return Response.json({error:"Connection test failed. Check the provider, model and key."},{status:502,headers:noStore});
  } finally { apiKey=null; }
}

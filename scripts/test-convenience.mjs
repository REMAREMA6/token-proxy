// Named keys, replace token, combined file, test button and Connect/Reconnect,
// against the real app, a real Postgres and a local stand-in for the providers.
// Needs the app running with TEST_UPSTREAM_ORIGIN and TEST_OAUTH_ORIGIN=http://127.0.0.1:4020.
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { execFileSync } from "node:child_process";

assert.equal(process.env.CI, "true");
const base = "http://127.0.0.1:3000";
const uid = randomUUID();
const db = (sql) => execFileSync("psql", [process.env.TEST_DATABASE_URL, "-X", "-qAt", "-v", "ON_ERROR_STOP=1", "-c", sql], { encoding: "utf8" }).trim();
db(`INSERT INTO users (id,email,password_hash) VALUES ('${uid}','conv-${uid}@test.invalid','x')`);
const payload = uid + "." + (Date.now() + 3600_000);
const cookie = "tp_session=" + payload + "." + createHmac("sha256", process.env.SESSION_SECRET).update(payload).digest("base64url");

// ---- stand-in provider ----
const valid = new Set(["pasted-good"]);
let issued = 0, refreshes = 0, lastAuth = "", lastUrl = "";
const refreshTokens = new Set();
const server = createServer(async (req, res) => {
  let body = ""; for await (const c of req) body += c;
  const send = (code, json) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(json)); };
  const url = new URL(req.url, "http://x");
  if (req.method === "POST" && /token$|access_token$/.test(url.pathname)) {
    const p = new URLSearchParams(body);
    if (p.get("grant_type") === "refresh_token") {
      refreshes++;
      // Single use, like GitHub, Cloudflare and Kilo.
      if (!refreshTokens.delete(p.get("refresh_token"))) return send(400, { error: "invalid_grant" });
    }
    const access = "access-" + ++issued, refresh = "refresh-" + issued;
    valid.add(access); refreshTokens.add(refresh);
    if (url.pathname === "/v2/oauth/access_token" && p.get("grant_type") !== "client_credentials") return send(200, { access_token: access, installation_id: "icfg_test", team_id: "team_1" });
    return send(200, { access_token: access, refresh_token: p.get("grant_type") === "client_credentials" ? undefined : refresh, expires_in: 3600 });
  }
  lastAuth = req.headers.authorization || ""; lastUrl = req.url;
  if (!valid.has(lastAuth.replace(/^Bearer /, ""))) return send(401, { message: "Bad credentials" });
  if (url.pathname === "/user") return send(200, { login: "octo" });
  return send(200, { ok: true });
});
await new Promise((r) => server.listen(4020, "127.0.0.1", r));

const api = (path, { method = "GET", json, headers = {} } = {}) => fetch(base + path, { method, redirect: "manual", headers: { cookie, ...(json ? { "content-type": "application/json" } : {}), ...headers }, body: json ? JSON.stringify(json) : undefined });
const ok = async (res, code = 200) => { assert.equal(res.status, code, await res.clone().text()); return res; };
const keyIn = (text) => [...text.matchAll(/Service key: `(px_live_[A-Za-z0-9_-]+)`/g)].map((m) => m[1]);
const forward = (service, key, path = "/user") => fetch(`${base}/api/forward/${service}/api.github.com${path}`, { headers: { authorization: "Bearer " + key } });

try {
  // A pasted token with a GitHub automation on it.
  const proxy = (await (await ok(await api("/api/proxies", { method: "POST", json: { name: "Pasted", value: "pasted-good" } }))).json()).id;
  const service = (await (await ok(await api("/api/services", { method: "POST", json: { proxy_id: proxy, type: "automation", template: "github" } }), 201)).json()).service.id;
  const generate = async (name) => keyIn(await (await ok(await api(`/api/services/${service}/generate`, { method: "POST", json: { name } }))).text())[0];

  // Named keys.
  const claude = await generate("Claude"), opencode = await generate("OpenCode");
  await ok(await forward(service, claude)); await ok(await forward(service, opencode));
  const claude2 = await generate("Claude");
  await ok(await forward(service, claude), 401); await ok(await forward(service, claude2)); await ok(await forward(service, opencode));
  const keyId = db(`SELECT id FROM service_keys WHERE service_id='${service}' AND name='OpenCode' AND revoked_at IS NULL`);
  await ok(await api(`/api/services/${service}/keys/${keyId}`, { method: "DELETE" }));
  await ok(await forward(service, opencode), 401); await ok(await forward(service, claude2));
  await ok(await api(`/api/services/${service}/keys/${keyId}`, { method: "DELETE" }), 404);
  console.log("ok named keys");

  // Test button and replace token.
  const test = async () => (await (await ok(await api(`/api/services/${service}/test`, { method: "POST" }))).json());
  assert.equal((await test()).ok, true);
  await ok(await api(`/api/proxies/${proxy}/token`, { method: "PUT", json: { value: "pasted-bad" } }));
  const failed = await test(); assert.equal(failed.ok, false); assert.match(failed.message, /401/);
  await ok(await api(`/api/proxies/${proxy}/token`, { method: "PUT", json: { value: "pasted-good" } }));
  await ok(await forward(service, claude2));
  await ok(await api(`/api/proxies/${proxy}/token`, { method: "PUT", json: { value: '{"tp_oauth":"github"}' } }), 400);
  await ok(await api(`/api/proxies/${proxy}`, { method: "PATCH", json: { is_active: false } }));
  assert.match((await test()).message, /paused/);
  await ok(await api(`/api/proxies/${proxy}`, { method: "PATCH", json: { is_active: true } }));
  console.log("ok test button and replace token");

  // One file for two services.
  const groqProxy = (await (await ok(await api("/api/proxies", { method: "POST", json: { name: "Groq", value: "pasted-good" } }))).json()).id;
  const groq = (await (await ok(await api("/api/services", { method: "POST", json: { proxy_id: groqProxy, type: "automation", template: "groq" } }), 201)).json()).service.id;
  const combined = await (await ok(await api("/api/skills/combined", { method: "POST", json: { ids: [service, groq], name: "All" } }))).text();
  assert.equal(keyIn(combined).length, 2);
  assert.equal(combined.match(/^---$/m) && combined.startsWith("---\nname: token-proxy-services"), true);
  await ok(await forward(service, keyIn(combined)[0])); await ok(await forward(service, claude2));
  await ok(await api("/api/skills/combined", { method: "POST", json: { ids: [] } }), 400);
  await ok(await api("/api/skills/combined", { method: "POST", json: { ids: [service, randomUUID()] } }), 404);
  console.log("ok combined file");

  // Connect needs the app details first; the secret is stored encrypted and never returned.
  const noClient = await api("/api/oauth/github/start");
  assert.match(noClient.headers.get("location"), /\/connections\?error=/);
  for (const p of ["github", "cloudflare", "vercel", "google"]) {
    await ok(await api(`/api/oauth/clients/${p}`, { method: "PUT", json: { client_id: p + "-id", client_secret: "very-secret-" + p, extra: p === "vercel" ? "my-slug" : p === "cloudflare" ? "account-settings.read" : "" } }));
  }
  assert.equal(db(`SELECT count(*) FROM user_oauth_clients WHERE user_id='${uid}' AND position('very-secret' in encode(ciphertext,'escape'))>0`), "0");
  const page = await (await ok(await api("/connections"))).text();
  assert.ok(!page.includes("very-secret"));
  const google = await api("/api/connect/google/start?scopes=https://www.googleapis.com/auth/drive.readonly");
  assert.match(google.headers.get("location"), /client_id=google-id/);
  console.log("ok app settings");

  const connect = async (provider, query = "") => {
    const start = await api(`/api/oauth/${provider}/start${query}`);
    const to = new URL(start.headers.get("location"));
    const done = await api(`/auth/${provider}/callback?code=abc&state=${encodeURIComponent(to.searchParams.get("state"))}`);
    const back = new URL(done.headers.get("location"));
    assert.equal(back.searchParams.get("error"), null);
    return { to, proxy: back.searchParams.get("proxy"), name: back.searchParams.get("connected") };
  };
  const expire = async (proxyId) => {
    const { sealToken, openToken, hex } = await import("../lib/crypto.js");
    const row = db(`SELECT encode(ciphertext,'hex'),encode(nonce,'hex'),encode(auth_tag,'hex'),encode(encrypted_dek,'hex'),key_version FROM secrets WHERE proxy_id='${proxyId}'`).split("|");
    const cred = JSON.parse(openToken({ ciphertext: Buffer.from(row[0], "hex"), nonce: Buffer.from(row[1], "hex"), authTag: Buffer.from(row[2], "hex"), encryptedDek: Buffer.from(row[3], "hex"), keyVersion: Number(row[4]) }, proxyId));
    const s = sealToken(JSON.stringify({ ...cred, expires_at: 1 }), proxyId);
    db(`UPDATE secrets SET ciphertext='\\x${hex(s.ciphertext).replace(/^\\x/, "")}', nonce='\\x${hex(s.nonce).replace(/^\\x/, "")}', auth_tag='\\x${hex(s.authTag).replace(/^\\x/, "")}', encrypted_dek='\\x${hex(s.encryptedDek).replace(/^\\x/, "")}' WHERE proxy_id='${proxyId}'`);
    return cred;
  };

  const gh = await connect("github");
  assert.equal(gh.to.host, "github.com"); assert.equal(gh.name, "GitHub - octo");
  const ghService = (await (await ok(await api("/api/services", { method: "POST", json: { proxy_id: gh.proxy, type: "automation", template: "github" } }), 201)).json()).service.id;
  const ghKey = keyIn(await (await ok(await api(`/api/services/${ghService}/generate`, { method: "POST" }))).text())[0];
  await ok(await forward(ghService, ghKey));
  const before = lastAuth;
  await expire(gh.proxy); refreshes = 0;
  // Many requests at once renew the single-use refresh token exactly once.
  for (const r of await Promise.all(Array.from({ length: 8 }, () => forward(ghService, ghKey)))) await ok(r);
  assert.equal(refreshes, 1); assert.notEqual(lastAuth, before);
  await expire(gh.proxy); await ok(await forward(ghService, ghKey)); assert.equal(refreshes, 2);
  console.log("ok github connect and renewal");

  // Reconnect keeps the proxy, the service and its key.
  const again = await connect("github", "?proxy=" + gh.proxy);
  assert.equal(again.proxy, gh.proxy); await ok(await forward(ghService, ghKey));
  assert.match((await api("/api/oauth/github/start?proxy=" + proxy)).headers.get("location"), /error=/);
  // A state made for one service is refused by another.
  const state = new URL((await api("/api/oauth/github/start")).headers.get("location")).searchParams.get("state");
  assert.match((await api(`/auth/cloudflare/callback?code=a&state=${encodeURIComponent(state)}`)).headers.get("location"), /error=/);
  console.log("ok reconnect");

  const cf = await connect("cloudflare");
  assert.equal(cf.to.searchParams.get("scope"), "account-settings.read offline_access");
  assert.ok(cf.to.searchParams.get("code_challenge"));
  const kilo = await connect("kilo");
  assert.equal(kilo.to.searchParams.get("client_id"), base + "/oauth/kilo-client.json");
  assert.equal((await (await api("/oauth/kilo-client.json")).json()).redirect_uris[0], base + "/auth/kilo/callback");
  const vercel = await connect("vercel");
  assert.equal(vercel.to.pathname, "/integrations/my-slug/new");
  const vs = (await (await ok(await api("/api/services", { method: "POST", json: { proxy_id: vercel.proxy, type: "direct", name: "Vercel", hosts: ["api.vercel.com"] } }), 201)).json()).service.id;
  const vKey = keyIn(await (await ok(await api(`/api/services/${vs}/generate`, { method: "POST" }))).text())[0];
  await ok(await fetch(`${base}/api/forward/${vs}/api.vercel.com/v9/projects`, { headers: { authorization: "Bearer " + vKey } }));
  assert.match(lastUrl, /teamId=team_1/);
  console.log("ok cloudflare, kilo, vercel");

  // Pages render.
  for (const path of ["/", "/services", "/connections", "/proxies/" + gh.proxy, "/proxies/" + proxy, "/services/" + service]) await ok(await api(path));
  console.log("ALL OK");
} finally {
  server.close();
  db(`DELETE FROM users WHERE id='${uid}'`);
}

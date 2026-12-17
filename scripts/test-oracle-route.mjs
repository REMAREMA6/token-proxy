// End-to-end test for the built-in Oracle automation service against the mock upstream:
// service creation, SKILL.md, signed API requests, host rule and OCI CLI command environment.
import assert from "node:assert/strict";
import { createHash, createHmac, createPublicKey, generateKeyPairSync, verify } from "node:crypto";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { sealToken } from "../lib/crypto.js";

const base = "http://127.0.0.1:3000";
const userId = "00000000-0000-4000-8000-000000000001";
const expires = Date.now() + 60 * 60 * 1000;
const payload = userId + "." + expires;
const cookie = "tp_session=" + payload + "." + createHmac("sha256", process.env.SESSION_SECRET).update(payload).digest("base64url");
const fixture = JSON.parse(readFileSync("/tmp/token-proxy-service-route-fixture.json", "utf8"));
assert.equal(process.env.CI, "true");
const request = (path, options = {}) => fetch(base + path, { ...options, headers: { cookie, ...(options.body ? { "content-type": "application/json" } : {}), ...(options.headers || {}) } });

const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const pem = privateKey.export({ type: "pkcs8", format: "pem" });
const fingerprint = createHash("md5").update(createPublicKey(privateKey).export({ type: "spki", format: "der" })).digest("hex").match(/../g).join(":");
const user = "ocid1.user.oc1..aaaaaaaaroutetestuser";
const tenancy = "ocid1.tenancy.oc1..aaaaaaaaroutetesttenancy";
const saved = `[DEFAULT]\nuser=${user}\nfingerprint=${fingerprint}\ntenancy=${tenancy}\nregion=us-ashburn-1\nkey_file=<path to your private keyfile> # TODO\n\n${pem}`;

async function createOracleService(proxyId) {
  const created = await request("/api/services", { method: "POST", body: JSON.stringify({ proxy_id: proxyId, type: "automation", template: "oracle" }) });
  assert.equal(created.status, 201, await created.clone().text());
  const service = (await created.json()).service;
  assert.equal(service.automation_template, "oracle");
  assert.deepEqual(service.hosts, ["oraclecloud.com"]);
  const generated = await request("/api/services/" + service.id + "/generate", { method: "POST" });
  assert.equal(generated.status, 200, await generated.clone().text());
  assert.match(generated.headers.get("content-disposition") || "", /oracle-automation-SKILL\.md/);
  const skill = await generated.text();
  const key = skill.match(/Service key: \x60(px_live_[A-Za-z0-9_-]+)\x60/)?.[1];
  assert.ok(key);
  return { service, skill, key };
}

// A proxy holding a real-format Oracle credential (config preview + private key).
// Inserted directly, like the shared fixture: the CI database keeps the legacy proxies
// table, which has no id default.
const proxyId = "00000000-0000-4000-8000-000000000145";
const psql = (query) => execFileSync("psql", [process.env.TEST_DATABASE_URL, "-X", "-qAt", "-v", "ON_ERROR_STOP=1", "-c", query], { encoding: "utf8" }).trim();
const sealed = sealToken(saved, proxyId);
const hex = (bytes) => Buffer.from(bytes).toString("hex");
psql(`INSERT INTO proxies(id,user_id,name,host,is_active) VALUES ('${proxyId}','${userId}','Oracle test key',NULL,true) ON CONFLICT (id) DO NOTHING`);
psql(`DELETE FROM secrets WHERE proxy_id='${proxyId}'`);
psql(`INSERT INTO secrets(proxy_id,ciphertext,nonce,auth_tag,encrypted_dek,key_version) VALUES ('${proxyId}',decode('${hex(sealed.ciphertext)}','hex'),decode('${hex(sealed.nonce)}','hex'),decode('${hex(sealed.authTag)}','hex'),decode('${hex(sealed.encryptedDek)}','hex'),${sealed.keyVersion})`);

const { service, skill, key } = await createOracleService(proxyId);
assert.match(skill, /name: oracle-automation/);
assert.match(skill, /\*\.oraclecloud\.com/);
assert.match(skill, /OCI_CLI_KEY_CONTENT/);
assert.match(skill, /mode: "command"/);
assert.ok(!skill.includes("PRIVATE KEY") && !skill.includes(fingerprint), "the SKILL.md must not contain the Oracle key or fingerprint");

const host = "iaas.us-ashburn-1.oraclecloud.com";
const api = (path, options = {}) => fetch(base + "/api/forward/" + service.id + "/" + host + path, { ...options, headers: { authorization: "Bearer " + key, ...(options.headers || {}) } });
function checkSignature(echo, method, names) {
  const auth = echo.headers.authorization;
  assert.match(auth, /^Signature version="1",/);
  assert.ok(auth.includes('keyId="' + tenancy + "/" + user + "/" + fingerprint + '"'));
  assert.ok(auth.includes('headers="' + names.join(" ") + '"'));
  const signingString = names.map((name) => name === "(request-target)" ? "(request-target): " + method.toLowerCase() + " " + echo.url : name + ": " + echo.headers[name]).join("\n");
  const signature = Buffer.from(auth.match(/signature="([^"]+)"/)[1], "base64");
  assert.ok(verify("sha256", Buffer.from(signingString), createPublicKey(privateKey), signature), "upstream must receive a valid OCI signature");
}

const list = await api("/20160918/instances?compartmentId=" + tenancy);
assert.equal(list.status, 200, await list.clone().text());
const listEcho = await list.json();
assert.equal(listEcho.method, "GET");
checkSignature(listEcho, "GET", ["date", "(request-target)", "host"]);

const postBody = JSON.stringify({ displayName: "always-free-vm" });
const post = await api("/20160918/instances", { method: "POST", headers: { "content-type": "application/json" }, body: postBody });
assert.equal(post.status, 200, await post.clone().text());
const postEcho = await post.json();
assert.equal(postEcho.body, postBody);
assert.equal(postEcho.headers["x-content-sha256"], createHash("sha256").update(postBody).digest("base64"));
checkSignature(postEcho, "POST", ["date", "(request-target)", "host", "content-length", "content-type", "x-content-sha256"]);

// The MCP tool accepts Oracle IDs (which contain "..") in the query, but not ".." as a path step.
const mcpApi = (path) => fetch(base + "/api/mcp", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "proxy_request", arguments: { mode: "api", service_id: service.id, service_key: key, host, method: "GET", path } } }) }).then((r) => r.json());
const mcpList = await mcpApi("/20160918/instances?compartmentId=" + tenancy);
assert.ok(!mcpList.result?.isError, JSON.stringify(mcpList));
assert.match(JSON.stringify(mcpList), /Signature version/);
for (const bad of ["/20160918/../user", "/20160918/%2e%2e/user", "/./x"]) {
  const refused = await mcpApi(bad);
  assert.ok(refused.result?.isError && /Bad path/.test(JSON.stringify(refused)), bad + " must be refused");
}

const stream = await api("/20160918/instances", { headers: { "x-token-proxy-transfer": "stream" } });
assert.equal(stream.status, 400);
assert.match((await stream.json()).error, /not supported by the Oracle automation service/);
const otherHost = await fetch(base + "/api/forward/" + service.id + "/api.github.com/user", { headers: { authorization: "Bearer " + key } });
assert.equal(otherHost.status, 403);
const bareHost = await fetch(base + "/api/forward/" + service.id + "/oraclecloud.com.evil.com/x", { headers: { authorization: "Bearer " + key } });
assert.equal(bareHost.status, 403);

const command = (executable, args) => fetch(base + "/s/" + service.id + "/" + host, { method: "POST", headers: { authorization: "Bearer " + key, "content-type": "application/json" }, body: JSON.stringify({ command: executable, args }) });
const tenancyOut = await (await command("printenv", ["OCI_CLI_TENANCY"])).json();
assert.equal(tenancyOut.exit_code, 0, tenancyOut.stderr);
assert.equal(tenancyOut.stdout.trim(), tenancy);
const keyOut = await (await command("printenv", ["OCI_CLI_KEY_CONTENT"])).json();
assert.equal(keyOut.stdout.trim(), "[REDACTED]");
const tokenOut = await (await command("printenv", ["GH_TOKEN"])).json();
assert.notEqual(tokenOut.exit_code, 0, "Oracle commands must not receive GH_TOKEN");

// A proxy whose saved token is not an Oracle credential gets a clear error, never a bearer token.
const wrong = await createOracleService(fixture.proxyId);
const wrongApi = await fetch(base + "/api/forward/" + wrong.service.id + "/" + host + "/20160918/instances", { headers: { authorization: "Bearer " + wrong.key } });
assert.equal(wrongApi.status, 400);
assert.match((await wrongApi.json()).error, /^Oracle credential is not valid: /);
const wrongCommand = await (await fetch(base + "/s/" + wrong.service.id + "/" + host, { method: "POST", headers: { authorization: "Bearer " + wrong.key, "content-type": "application/json" }, body: JSON.stringify({ command: "printenv", args: [] }) })).json();
assert.equal(wrongCommand.exit_code, 2);
assert.match(wrongCommand.stderr, /^Oracle credential is not valid: /);

console.log("Oracle automation route tests passed");

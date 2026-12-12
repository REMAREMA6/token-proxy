import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

const base = "http://127.0.0.1:3000";
const userId = "00000000-0000-4000-8000-000000000001";
const expires = Date.now() + 60 * 60 * 1000;
const payload = `${userId}.${expires}`;
const signature = createHmac("sha256", process.env.SESSION_SECRET).update(payload).digest("base64url");
const cookie = `tp_session=${payload}.${signature}`;
const fixture = JSON.parse(readFileSync("/tmp/token-proxy-service-route-fixture.json", "utf8"));
const db = process.env.TEST_DATABASE_URL;
assert.equal(process.env.CI, "true");
assert.ok(db, "TEST_DATABASE_URL is required");
const psql = (query) => execFileSync("psql", [db, "-X", "-qAt", "-v", "ON_ERROR_STOP=1", "-c", query], { encoding: "utf8" }).trim();
async function request(path, options = {}) {
  return fetch(base + path, {
    ...options,
    headers: { cookie, ...(options.body ? { "content-type": "application/json" } : {}), ...(options.headers || {}) },
  });
}
const created = await request("/api/services", {
  method: "POST",
  body: JSON.stringify({
    name: "Job D direct service",
    proxy_id: fixture.proxyId,
    hosts: ["api.github.com"],
    user_instructions: "Use the token only for the requested repository work.",
    extra_info: "CI fixture only.",
  }),
});
assert.equal(created.status, 201, await created.clone().text());
const createdBody = await created.json();
const serviceId = createdBody.service.id;
assert.deepEqual(createdBody.service.hosts, ["api.github.com"]);
console.log("PASS: owner created a direct service attached to an existing proxy.");

const firstFileResponse = await request(`/api/services/${serviceId}/generate`, { method: "POST" });
assert.equal(firstFileResponse.status, 200);
assert.match(firstFileResponse.headers.get("content-type"), /text\/markdown/);
const firstFile = await firstFileResponse.text();
const firstKey = firstFile.match(/Service key: \`(px_live_[A-Za-z0-9_-]+)\`/)?.[1];
assert.ok(firstKey, "first downloaded file must contain its service key");
assert.match(firstFile, /## 1\. Access \(fixed by the service owner\)/);
assert.match(firstFile, /### Choose the access path/);
assert.match(firstFile, /Direct proxy access first/);
assert.match(firstFile, /MCP fallback/);
assert.match(firstFile, /Both access paths support \*\*API requests and command requests\*\*/);
assert.match(firstFile, /### Direct HTTP request formats/);
assert.match(firstFile, /Large file transfer:/);
assert.match(firstFile, /x-token-proxy-transfer: stream/);
assert.match(firstFile, /MCP binary downloads use a temporary, single-use link that expires after 10 minutes/);
assert.match(firstFile, /body_base64/);
assert.match(firstFile, /range: bytes=start-end/);
assert.ok(firstFile.includes("API request:") && firstFile.includes("Authorization Bearer header"));
assert.ok(firstFile.includes("Command request:") && firstFile.includes("separate argument array"));
assert.match(firstFile, /### MCP fallback request formats/);
assert.match(firstFile, /proxy_request/);
assert.ok(firstFile.includes('mode: "api"') && firstFile.includes('mode: "command"'));
assert.ok(firstFile.includes("http://127.0.0.1:3000/api/mcp"));
assert.doesNotMatch(firstFile, /## MCP connection and setup/);
assert.match(firstFile, /## 2\. User instructions[\s\S]*Use the token only for the requested repository work\./);
assert.match(firstFile, /## 3\. Additional information[\s\S]*CI fixture only\./);
console.log("PASS: first Generate returned the three-part SKILL.md as a download response.");

const secondFileResponse = await request(`/api/services/${serviceId}/generate`, { method: "POST" });
assert.equal(secondFileResponse.status, 200);
const secondFile = await secondFileResponse.text();
const secondKey = secondFile.match(/Service key: \`(px_live_[A-Za-z0-9_-]+)\`/)?.[1];
assert.ok(secondKey && secondKey !== firstKey, "second generation must issue a different key");
const revoked = await request(`/s/${serviceId}/api.github.com`, { method: "POST", body: JSON.stringify({command:"node",args:["-e","process.stdout.write('x')"]}), headers: { authorization: `Bearer ${firstKey}` } });
assert.equal(revoked.status, 401);
assert.match((await revoked.json()).error, /invalid or revoked/i);
const active = await request(`/s/${serviceId}/api.github.com`, { method: "POST", body: JSON.stringify({command:"node",args:["-e","process.stdout.write('command-ran')"]}), headers: { authorization: `Bearer ${secondKey}` } });
assert.equal(active.status, 200, await active.clone().text());
assert.equal((await active.json()).stdout, "command-ran");
console.log("PASS: generating twice revoked the first key; the second key authenticated through the service route.");

const edited = await request(`/api/services/${serviceId}`, {
  method: "PATCH",
  body: JSON.stringify({
    name: "Job D edited service",
    hosts: ["example.com"],
    user_instructions: "Updated instruction.",
    extra_info: "Updated details.",
  }),
});
assert.equal(edited.status, 200, await edited.clone().text());
const oldHost = await request(`/s/${serviceId}/api.github.com`, { method: "POST", body: JSON.stringify({command:"node",args:[]}), headers: { authorization: `Bearer ${secondKey}` } });
assert.equal(oldHost.status, 403);
const newHost = await request(`/s/${serviceId}/example.com`, { method: "POST", body: JSON.stringify({command:"node",args:["-e","process.stdout.write('new-host-ok')"]}), headers: { authorization: `Bearer ${secondKey}` } });
assert.equal(newHost.status, 200, await newHost.clone().text());
assert.equal((await newHost.json()).stdout, "new-host-ok");
console.log("PASS: editing the allowlist blocked the old host and enabled the new host.");

const listing = await request("/api/services");
assert.equal(listing.status, 200);
const listBody = await listing.json();
assert.ok(listBody.services.some((service) => service.id === serviceId && service.name === "Job D edited service"));
const detail = await request(`/api/services/${serviceId}`);
assert.equal(detail.status, 200);
assert.deepEqual((await detail.json()).service.hosts, ["example.com"]);
console.log("PASS: the owner's service list and detail show the saved edits.");

const removed = await request(`/api/services/${serviceId}`, { method: "DELETE" });
assert.equal(removed.status, 200);
assert.equal(psql(`SELECT count(*) FROM services WHERE id='${serviceId}'`), "0");
assert.equal(psql(`SELECT count(*) FROM proxies WHERE id='${fixture.proxyId}'`), "1");
assert.equal(psql(`SELECT count(*) FROM secrets WHERE proxy_id='${fixture.proxyId}'`), "1");
assert.equal(psql(`SELECT count(*) FROM service_keys WHERE service_id='${serviceId}'`), "0");
assert.equal(psql(`SELECT count(*) FROM service_hosts WHERE service_id='${serviceId}'`), "0");
assert.equal(psql("SELECT count(*) FROM information_schema.columns WHERE table_schema='public' AND column_name ILIKE '%skill%'"), "0");
const proxyStillWorks = await request(`/p/${fixture.proxyId}`, {
  method: "POST", body: JSON.stringify({command:"node",args:["-e","process.stdout.write('legacy-ok')"]}),
  headers: { authorization: `Bearer ${fixture.proxyKey}` },
});
assert.equal(proxyStillWorks.status, 200, await proxyStillWorks.clone().text());
assert.equal((await proxyStillWorks.json()).stdout, "legacy-ok");
console.log("PASS: deleting the service removed its credentials/hosts but preserved a working proxy and encrypted token.");
console.log("PASS: generated SKILL.md content is not stored in a database column.");

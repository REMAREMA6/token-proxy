import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const base = "http://127.0.0.1:3000";
const f = JSON.parse(readFileSync("/tmp/token-proxy-service-route-fixture.json", "utf8"));
// test-service-route deliberately revokes service A's key; use service B for this independent route test.
const serviceId = f.serviceB;
const serviceKey = f.serviceKeyB;
const auth = { authorization: `Bearer ${serviceKey}` };
const denied = await fetch(base + `/api/forward/${serviceId}/api.github.com/user/repos`, { headers: auth });
assert.equal(denied.status, 403, await denied.clone().text());
assert.match((await denied.json()).error, /host is not allowed/i);

const unauthenticated = await fetch(base + `/api/forward/${serviceId}/example.com/user/repos`);
assert.equal(unauthenticated.status, 401);

const invalidKey = await fetch(base + `/api/forward/${serviceId}/example.com/user/repos`, {
  headers: { authorization: "Bearer px_live_invalidinvalidinvalid" },
});
assert.equal(invalidKey.status, 401);

const read = await fetch(base + `/api/forward/${serviceId}/example.com/user/repos?per_page=30&sort=updated`, {
  headers: auth,
});
assert.equal(read.status, 200, await read.clone().text());
assert.match(read.headers.get("content-type") || "", /application\/json/i);
const repos = await read.json();
assert.equal(repos[0].full_name, "example/fixture-repo");

const created = await fetch(base + `/api/forward/${serviceId}/example.com/repos/example/fixture-repo/issues`, {
  method: "POST",
  headers: { ...auth, "content-type": "application/json" },
  body: JSON.stringify({ title: "Approved test issue", body: "CI only" }),
});
assert.equal(created.status, 201, await created.clone().text());
assert.equal((await created.json()).number, 42);

const unsupported = await fetch(base + `/api/forward/${serviceId}/example.com/user/repos`, { method: "OPTIONS" });
// Next.js automatically answers OPTIONS with 204 for a route that exports HTTP handlers.\nassert.equal(unsupported.status, 204);

// The command-execution route remains POST-only and must not become an API forwarder.
const commandGet = await fetch(base + `/s/${serviceId}/example.com`, { headers: auth });
assert.equal(commandGet.status, 405);
console.log("PASS: dedicated API route forwards GET and POST, enforces auth/host allowlist, and leaves Docker route POST-only.");

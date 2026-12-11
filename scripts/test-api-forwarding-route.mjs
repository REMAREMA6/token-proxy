import assert from "node:assert/strict";
import { createHash } from "node:crypto";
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

// Explicit transfer mode streams request and response bodies instead of buffering them.
const transferHeaders = { ...auth, "x-token-proxy-transfer": "stream", "content-type": "application/octet-stream" };
const uploadBytes = Buffer.alloc(1536 * 1024, 0x41);
const upload = await fetch(base + `/api/forward/${serviceId}/example.com/stream/upload`, {
  method: "PUT", headers: transferHeaders, body: uploadBytes,
});
assert.equal(upload.status, 200, await upload.clone().text());
assert.equal((await upload.json()).received_bytes, uploadBytes.byteLength);

const download = await fetch(base + `/api/forward/${serviceId}/example.com/stream/download`, {
  headers: { ...auth, "x-token-proxy-transfer": "stream" },
});
assert.equal(download.status, 200);
assert.match(download.headers.get("content-disposition") || "", /fixture\.bin/);
const downloaded = Buffer.from(await download.arrayBuffer());
assert.equal(downloaded.byteLength, 1536 * 1024);
assert.equal(downloaded[0], 0x5a);
assert.equal(downloaded.at(-1), 0x5a);
const expectedDownloadHash = createHash("sha256").update(Buffer.alloc(1536 * 1024, 0x5a)).digest("hex");
assert.equal(createHash("sha256").update(downloaded).digest("hex"), expectedDownloadHash);

const redacted = await fetch(base + `/api/forward/${serviceId}/example.com/stream/redact`, {
  headers: { ...auth, "x-token-proxy-transfer": "stream" },
});
assert.equal(redacted.status, 200);
assert.equal(await redacted.text(), "prefix:[REDACTED]:suffix");

// Unknown-length/chunked uploads are limited while streaming, not only by Content-Length.
const oversizedStream = new ReadableStream({
  start(controller) {
    controller.enqueue(new Uint8Array(1024 * 1024));
    controller.enqueue(new Uint8Array(1024 * 1024));
    controller.enqueue(new Uint8Array(1));
    controller.close();
  },
});
const oversized = await fetch(base + `/api/forward/${serviceId}/example.com/stream/upload`, {
  method: "PUT",
  headers: { ...auth, "x-token-proxy-transfer": "stream", "content-type": "application/octet-stream" },
  body: oversizedStream,
  duplex: "half",
});
assert.equal(oversized.status, 413, await oversized.clone().text());

const unsupported = await fetch(base + `/api/forward/${serviceId}/example.com/user/repos`, { method: "OPTIONS" });
// Next.js automatically answers OPTIONS with 204 for a route that exports HTTP handlers.\nassert.equal(unsupported.status, 204);

// The command-execution route remains POST-only and must not become an API forwarder.
const commandGet = await fetch(base + `/s/${serviceId}/example.com`, { headers: auth });
assert.equal(commandGet.status, 405);
console.log("PASS: dedicated API route forwards GET and POST, enforces auth/host allowlist, and leaves Docker route POST-only.");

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
const uploadResult = await upload.json();
assert.equal(uploadResult.received_bytes, uploadBytes.byteLength);
assert.equal(uploadResult.content_length, String(uploadBytes.byteLength));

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

const mcpUploadBytes = Buffer.alloc(64 * 1024, 0x42);
const mcpUploadResponse = await fetch(base + "/api/mcp", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ jsonrpc: "2.0", id: 11, method: "tools/call", params: { name: "proxy_request", arguments: {
    mode: "api", service_id: serviceId, service_key: serviceKey, host: "example.com",
    method: "PUT", path: "/stream/upload", body_base64: mcpUploadBytes.toString("base64"),
    content_type: "application/octet-stream",
  } } }),
});
assert.equal(mcpUploadResponse.status, 200, await mcpUploadResponse.clone().text());
const mcpUploadPayload = await mcpUploadResponse.json();
assert.equal(mcpUploadPayload.result.isError, false, JSON.stringify(mcpUploadPayload));
assert.match(mcpUploadPayload.result.content[0].text, /received_bytes.*65536/);

const mcpDownloadResponse = await fetch(base + "/api/mcp", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ jsonrpc: "2.0", id: 12, method: "tools/call", params: { name: "proxy_request", arguments: {
    mode: "api", service_id: serviceId, service_key: serviceKey, host: "example.com",
    method: "GET", path: "/stream/download", range: "bytes=0-524287",
  } } }),
});
assert.equal(mcpDownloadResponse.status, 200, await mcpDownloadResponse.clone().text());
const mcpDownloadPayload = await mcpDownloadResponse.json();
assert.equal(mcpDownloadPayload.result.isError, false, JSON.stringify(mcpDownloadPayload));
const mcpDownloadUrl = mcpDownloadPayload.result.content[0].text.match(/https?:\\/\\/[^\\s]+/)?.[0];
assert.ok(mcpDownloadUrl, JSON.stringify(mcpDownloadPayload));
const mcpDownloadFileResponse = await fetch(mcpDownloadUrl);
assert.equal(mcpDownloadFileResponse.status, 200);
const mcpDownloaded = Buffer.from(await mcpDownloadFileResponse.arrayBuffer());
assert.equal(mcpDownloaded.byteLength, 512 * 1024);
assert.equal(createHash("sha256").update(mcpDownloaded).digest("hex"),
  createHash("sha256").update(Buffer.alloc(512 * 1024, 0x5a)).digest("hex"));
assert.equal((await fetch(mcpDownloadUrl)).status, 404, "MCP download link must be single-use");

const mcpDownloadChunks = [];
for (let start = 0; start < 1536 * 1024; start += 512 * 1024) {
  const end = start + 512 * 1024 - 1;
  const chunkResponse = await fetch(base + "/api/mcp", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 20 + start / (512 * 1024), method: "tools/call", params: { name: "proxy_request", arguments: {
      mode: "api", service_id: serviceId, service_key: serviceKey, host: "example.com",
      method: "GET", path: "/stream/download", range: "bytes=" + start + "-" + end,
    } } }),
  });
  assert.equal(chunkResponse.status, 200, await chunkResponse.clone().text());
  const chunkPayload = await chunkResponse.json();
  assert.equal(chunkPayload.result.isError, false, JSON.stringify(chunkPayload));
  assert.match(chunkPayload.result.content[0].text, new RegExp("bytes " + start + "-" + end + "/1572864"));
  const chunkUrl = chunkPayload.result.content[0].text.match(/https?:\\/\\/[^\\s]+/)?.[0];
  assert.ok(chunkUrl, JSON.stringify(chunkPayload));
  const chunkFile = await fetch(chunkUrl);
  assert.equal(chunkFile.status, 200);
  mcpDownloadChunks.push(Buffer.from(await chunkFile.arrayBuffer()));
  assert.equal((await fetch(chunkUrl)).status, 404, "MCP range links must be single-use");
}
const reconstructedMcpDownload = Buffer.concat(mcpDownloadChunks);
assert.equal(reconstructedMcpDownload.byteLength, 1536 * 1024);
assert.equal(createHash("sha256").update(reconstructedMcpDownload).digest("hex"),
  createHash("sha256").update(Buffer.alloc(1536 * 1024, 0x5a)).digest("hex"));

const uploadChunkA = Buffer.alloc(256 * 1024, 0x43);
const uploadChunkB = Buffer.alloc(256 * 1024, 0x44);
for (const [index, chunk] of [uploadChunkA, uploadChunkB].entries()) {
  const start = index * chunk.byteLength;
  const end = start + chunk.byteLength - 1;
  const chunkUploadResponse = await fetch(base + "/api/mcp", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 30 + index, method: "tools/call", params: { name: "proxy_request", arguments: {
      mode: "api", service_id: serviceId, service_key: serviceKey, host: "example.com",
      method: "PUT", path: "/stream/chunk-upload", body_base64: chunk.toString("base64"),
      content_type: "application/octet-stream", content_range: "bytes " + start + "-" + end + "/524288",
    } } }),
  });
  assert.equal(chunkUploadResponse.status, 200, await chunkUploadResponse.clone().text());
  const chunkUploadPayload = await chunkUploadResponse.json();
  assert.equal(chunkUploadPayload.result.isError, false, JSON.stringify(chunkUploadPayload));
  const chunkUploadResult = JSON.parse(chunkUploadPayload.result.content[0].text.substring(9));
  assert.equal(chunkUploadResult.received_bytes, 256 * 1024);
  assert.equal(chunkUploadResult.content_range, "bytes " + start + "-" + end + "/524288");
}

const invalidMcpRangeResponse = await fetch(base + "/api/mcp", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ jsonrpc: "2.0", id: 13, method: "tools/call", params: { name: "proxy_request", arguments: {
    mode: "api", service_id: serviceId, service_key: serviceKey, host: "example.com",
    method: "GET", path: "/stream/download", range: "bytes=0-524288",
  } } }),
});
const invalidMcpRangePayload = await invalidMcpRangeResponse.json();
assert.equal(invalidMcpRangePayload.result.isError, true);
assert.match(invalidMcpRangePayload.result.content[0].text, /Invalid range/);

const tooLargeMcpUpload = Buffer.alloc(512 * 1024 + 1, 0x41);
const tooLargeMcpUploadResponse = await fetch(base + "/api/mcp", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ jsonrpc: "2.0", id: 14, method: "tools/call", params: { name: "proxy_request", arguments: {
    mode: "api", service_id: serviceId, service_key: serviceKey, host: "example.com",
    method: "PUT", path: "/stream/upload", body_base64: tooLargeMcpUpload.toString("base64"),
  } } }),
});
const tooLargeMcpUploadPayload = await tooLargeMcpUploadResponse.json();
assert.equal(tooLargeMcpUploadPayload.result.isError, true);
assert.match(tooLargeMcpUploadPayload.result.content[0].text, /no larger than 512 KiB/);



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

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
// lib/reqlog.js is an ES module inside a package without "type": "module", so load it from source.
const libSrc = readFileSync(new URL("../lib/reqlog.js", import.meta.url), "utf8");
const { logRequest, markReason, outcome, pathOnly } =
  await import("data:text/javascript;base64," + Buffer.from(libSrc).toString("base64"));

// pathOnly drops the query string and caps length
assert.equal(pathOnly("/v1/machines?token=SECRET"), "/v1/machines");
assert.equal(pathOnly("/" + "a".repeat(500)).length, 200);

// outcome tells proxy refusals apart from upstream errors
assert.deepEqual(outcome(markReason(new Response("x", { status: 403 }), "Host is not allowed for this service")),
  { status: 403, by: "proxy", reason: "Host is not allowed for this service" });
assert.deepEqual(outcome(new Response("x", { status: 502 })), { status: 502, by: "upstream" });
assert.deepEqual(outcome(new Response("x", { status: 200 })), { status: 200 });

// a log line is one JSON line with a [req] prefix
const lines = [];
const orig = console.log;
console.log = (l) => lines.push(l);
logRequest({ route: "forward", status: 403 });
console.log = orig;
assert.equal(lines.length, 1);
assert.ok(lines[0].startsWith("[req] "));
assert.equal(JSON.parse(lines[0].slice(6)).status, 403);

// the logging code must not mention secrets
assert.ok(!/service_?key|authorization|body/i.test(libSrc.replace(/Never log keys, tokens, headers or bodies\./, "")));
console.log("request logging tests passed");

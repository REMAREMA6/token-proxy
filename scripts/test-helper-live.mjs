import assert from "node:assert/strict";
import { createHmac } from "node:crypto";

assert.equal(process.env.CI, "true", "Live helper test may run only in CI");
assert.ok(process.env.KILOGATE, "KILOGATE Actions secret is required");
assert.ok(process.env.SESSION_SECRET, "SESSION_SECRET is required");

const userId = "00000000-0000-4000-8000-000000000001";
const expires = Date.now() + 30 * 60 * 1000;
const payload = `${userId}.${expires}`;
const signature = createHmac("sha256", process.env.SESSION_SECRET)
  .update(payload)
  .digest("base64url");

const response = await fetch("http://127.0.0.1:3000/api/helper", {
  method: "POST",
  headers: {
    cookie: `tp_session=${payload}.${signature}`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    messages: [{ role: "user", content: "Suggest one useful next step for my workspace. Reply in one short sentence." }],
  }),
  signal: AbortSignal.timeout(330_000),
});
assert.equal(response.status, 200, `Live helper route returned HTTP ${response.status}`);
const result = await response.json();
assert.equal(typeof result.reply, "string");
assert.ok(result.reply.trim().length > 0, "Live helper route must return model text");
assert.ok(result.reply.length <= 1800, "Live helper reply must respect the response cap");
process.stdout.write("PASS: authenticated /api/helper returned a real Kilo model reply using synthetic CI workspace data.\\n");

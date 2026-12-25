import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

const base = "http://127.0.0.1:3000";
const userId = "00000000-0000-4000-8000-000000000001";
const expires = Date.now() + 60 * 60 * 1000;
const payload = userId + "." + expires;
const signature = createHmac("sha256", process.env.SESSION_SECRET).update(payload).digest("base64url");
const cookie = "tp_session=" + payload + "." + signature;
const fixture = JSON.parse(readFileSync("/tmp/token-proxy-service-route-fixture.json", "utf8"));
const providerToken = fixture.token;
assert.equal(process.env.CI, "true");
const psql = (query) => execFileSync("psql", [process.env.TEST_DATABASE_URL, "-X", "-qAt", "-v", "ON_ERROR_STOP=1", "-c", query], { encoding: "utf8" }).trim();

async function request(path, options = {}) {
  return fetch(base + path, {
    ...options,
    headers: {
      cookie,
      ...(options.body ? { "content-type": "application/json" } : {}),
      ...(options.headers || {}),
    },
  });
}

const providers = [
  {
    template: "gemini",
    name: "Gemini automation",
    host: "generativelanguage.googleapis.com",
    skillName: "gemini-automation",
    authKind: "x-goog-api-key",
    modelsPath: "/v1beta/models",
    writePath: "/v1beta/interactions",
    writeBody: { model: "gemini-flash-latest", input: "Hello through the proxy." },
    skillPatterns: [/x-goog-api-key/, /\/v1beta\/interactions/, /model_output/, /previous_interaction_id/, /\/v1beta\/models/],
  },
  {
    template: "groq",
    name: "Groq automation",
    host: "api.groq.com",
    skillName: "groq-automation",
    authKind: "bearer",
    modelsPath: "/openai/v1/models",
    writePath: "/openai/v1/chat/completions",
    writeBody: { model: "fixture-model", messages: [{ role: "user", content: "Hello through the proxy." }] },
    skillPatterns: [/\/openai\/v1\/chat\/completions/, /\/openai\/v1\/models/, /\/openai\/v1\/responses/, /Authorization: Bearer/],
  },
  {
    template: "kilo",
    name: "Kilo Code automation",
    host: "ai-gateway.kilo.ai",
    skillName: "kilo-automation",
    authKind: "bearer",
    modelsPath: "/api/v1/models",
    writePath: "/api/v1/chat/completions",
    writeBody: { model: "fixture-model", messages: [{ role: "user", content: "Hello through the proxy." }] },
    skillPatterns: [/\/api\/v1\/chat\/completions/, /\/api\/v1\/models/, /Kilo Code/, /Authorization: Bearer/],
  },
  {
    template: "nvidia",
    name: "NVIDIA automation",
    host: "integrate.api.nvidia.com",
    skillName: "nvidia-automation",
    authKind: "bearer",
    modelsPath: "/v1/models",
    writePath: "/v1/chat/completions",
    writeBody: { model: "fixture-model", messages: [{ role: "user", content: "Hello through the proxy." }] },
    skillPatterns: [/\/v1\/chat\/completions/, /\/v1\/models/, /NVIDIA/, /Authorization: Bearer/],
  },
  {
    template: "instabox",
    name: "InstaBox automation",
    host: "api.instabox.sh",
    skillName: "instabox-automation",
    authKind: "bearer",
    modelsPath: "/v1/machines",
    writePath: "/v1/machines/m_fixture/exec",
    writeBody: { cmd: "uname -a", timeoutSeconds: 60 },
    skillPatterns: [/\/v1\/machines\/\{id\}\/exec/, /\/v1\/machines/, /Idempotency-Key/, /Authorization: Bearer/],
  },
];

function assertAuthEcho(echo, provider) {
  if (provider.authKind === "x-goog-api-key") {
    assert.equal(echo.headers["x-goog-api-key"], "[REDACTED]", provider.template + " must send x-goog-api-key");
    assert.equal(echo.headers.authorization, null, provider.template + " must not send Authorization");
  } else {
    assert.equal(echo.headers.authorization, "Bearer [REDACTED]", provider.template + " must send Bearer auth");
    assert.equal(echo.headers["x-goog-api-key"], null, provider.template + " must not send x-goog-api-key");
  }
}

const invalidTemplate = await request("/api/services", {
  method: "POST",
  body: JSON.stringify({ proxy_id: fixture.proxyId, type: "automation", template: "gemini-pro" }),
});
assert.equal(invalidTemplate.status, 400, "unknown automation templates must be rejected");
assert.match((await invalidTemplate.json()).error, /invalid automation template/i);

const createdServices = [];
for (const provider of providers) {
  const badType = await request("/api/services", {
    method: "POST",
    body: JSON.stringify({ proxy_id: fixture.proxyId, type: "direct", template: provider.template }),
  });
  assert.equal(badType.status, 400, provider.template + " must reject direct service type");

  const fixedHosts = await request("/api/services", {
    method: "POST",
    body: JSON.stringify({ proxy_id: fixture.proxyId, type: "automation", template: provider.template, hosts: ["example.com"] }),
  });
  assert.equal(fixedHosts.status, 400, provider.template + " must reject a caller-supplied host");
  assert.match((await fixedHosts.json()).error, /fixed/i);

  const extraField = await request("/api/services", {
    method: "POST",
    body: JSON.stringify({
      proxy_id: fixture.proxyId,
      type: "automation",
      template: provider.template,
      user_instructions: "Not allowed",
    }),
  });
  assert.equal(extraField.status, 400, provider.template + " must reject extra editable fields");
  assert.match((await extraField.json()).error, /fixed/i);

  const override = await request("/api/services", {
    method: "POST",
    body: JSON.stringify({
      proxy_id: fixture.proxyId,
      type: "automation",
      template: provider.template,
      name: "Overridden",
      hosts: ["example.com"],
      user_instructions: "Not allowed",
    }),
  });
  assert.equal(override.status, 400, provider.template + " must reject fixed-field overrides");
  assert.match((await override.json()).error, /fixed/i);

  const create = await request("/api/services", {
    method: "POST",
    body: JSON.stringify({ proxy_id: fixture.proxyId, type: "automation", template: provider.template }),
  });
  assert.equal(create.status, 201, await create.clone().text());
  const service = (await create.json()).service;
  assert.equal(service.name, provider.name);
  assert.equal(service.type, "automation");
  assert.equal(service.automation_template, provider.template);
  assert.deepEqual(service.hosts, [provider.host]);

  const detail = await request("/api/services/" + service.id);
  assert.equal(detail.status, 200);
  const loaded = (await detail.json()).service;
  assert.equal(loaded.name, provider.name);
  assert.deepEqual(loaded.hosts, [provider.host]);

  const generate = await request("/api/services/" + service.id + "/generate", { method: "POST" });
  assert.equal(generate.status, 200, await generate.clone().text());
  assert.match(generate.headers.get("content-disposition") || "", new RegExp(`filename="${provider.skillName}-SKILL.md"`));
  const skill = await generate.text();
  assert.match(skill, new RegExp("^---\\nname: " + provider.skillName + "\\n"));
  for (const pattern of provider.skillPatterns) assert.match(skill, pattern);
  assert.match(skill, /API-only service/);
  assert.match(skill, /mode: "api"/);
  assert.match(skill, /\/api\/mcp/);
  assert.doesNotMatch(skill, /mode: "command"/);
  assert.doesNotMatch(skill, /Command endpoint:/);
  assert.ok(!skill.includes(providerToken), "generated skill must not include the real provider token");
  assert.match(skill, /Never print or repeat the Token Proxy service key/);
  const key = skill.match(/Service key: `(px_live_[A-Za-z0-9_-]+)`/)?.[1];
  assert.ok(key, "generated skill must include its service key");

  const authError = await fetch(base + "/api/forward/" + service.id + "/" + provider.host + "/provider-auth-error", {
    headers: { authorization: "Bearer " + key },
  });
  assert.equal(authError.status, 401, await authError.clone().text());
  const authErrorText = await authError.text();
  assert.ok(!authErrorText.includes(providerToken), provider.template + " provider token must be redacted from error responses");
  assert.match(authErrorText, /\[REDACTED\]/);
  assertAuthEcho(JSON.parse(authErrorText), provider);

  const models = await fetch(base + "/api/forward/" + service.id + "/" + provider.host + provider.modelsPath, {
    headers: { authorization: "Bearer " + key, "x-goog-api-key": "client-spoofed-provider-key" },
  });
  assert.equal(models.status, 200, await models.clone().text());
  const modelsText = await models.text();
  assert.ok(!modelsText.includes(providerToken), provider.template + " provider token must be redacted from responses");
  assert.match(modelsText, /\[REDACTED\]/);
  const modelsJson = JSON.parse(modelsText);
  assert.equal(modelsJson.path, provider.modelsPath);
  assert.equal(modelsJson.method, "GET");
  assertAuthEcho(modelsJson, provider);

  const write = await fetch(base + "/api/forward/" + service.id + "/" + provider.host + provider.writePath, {
    method: "POST",
    headers: {
      authorization: "Bearer " + key,
      "content-type": "application/json",
      "x-goog-api-key": "client-spoofed-provider-key",
    },
    body: JSON.stringify(provider.writeBody),
  });
  assert.equal(write.status, 200, await write.clone().text());
  const writeText = await write.text();
  assert.ok(!writeText.includes(providerToken), provider.template + " provider token must be redacted from write responses");
  const writeJson = JSON.parse(writeText);
  assert.equal(writeJson.path, provider.writePath);
  assert.equal(writeJson.method, "POST");
  assert.equal(writeJson.body, JSON.stringify(provider.writeBody));
  assertAuthEcho(writeJson, provider);

  const mcpApi = await fetch(base + "/api/mcp", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 100 + createdServices.length,
      method: "tools/call",
      params: {
        name: "proxy_request",
        arguments: { mode: "api", service_id: service.id, service_key: key, host: provider.host, method: "GET", path: provider.modelsPath },
      },
    }),
  });
  assert.equal(mcpApi.status, 200);
  const mcpApiJson = await mcpApi.json();
  assert.equal(mcpApiJson.result.isError, false, JSON.stringify(mcpApiJson));
  const mcpApiText = mcpApiJson.result.content[0].text;
  assert.match(mcpApiText, /HTTP 200/);
  assert.ok(mcpApiText.includes(provider.modelsPath));
  assert.ok(!mcpApiText.includes(providerToken), provider.template + " MCP response must not include provider token");
  assert.ok(!JSON.stringify(mcpApiJson).includes(key), provider.template + " MCP response must not include service key");

  const command = await fetch(base + "/s/" + service.id + "/" + provider.host, {
    method: "POST",
    headers: { authorization: "Bearer " + key, "content-type": "application/json" },
    body: JSON.stringify({ command: "node", args: ["-e", "process.stdout.write('must-not-run')"] }),
  });
  assert.equal(command.status, 400, await command.clone().text());
  assert.match((await command.json()).error, /API requests only/);

  const mcpCommand = await fetch(base + "/api/mcp", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 200 + createdServices.length,
      method: "tools/call",
      params: {
        name: "proxy_request",
        arguments: {
          mode: "command", service_id: service.id, service_key: key, host: provider.host,
          command: "node", args: ["-e", "process.stdout.write('must-not-run')"],
        },
      },
    }),
  });
  assert.equal(mcpCommand.status, 200);
  const mcpCommandJson = await mcpCommand.json();
  assert.equal(mcpCommandJson.result.isError, true);
  assert.match(mcpCommandJson.result.content[0].text, /API requests only/);

  const deniedHost = await fetch(base + "/api/forward/" + service.id + "/example.com/v1/models", {
    headers: { authorization: "Bearer " + key },
  });
  assert.equal(deniedHost.status, 403);
  assert.ok(!(await deniedHost.text()).includes(providerToken), "denied-host errors must not leak the provider token");

  const immutable = await request("/api/services/" + service.id, {
    method: "PATCH",
    body: JSON.stringify({ name: "Changed", hosts: ["example.com"] }),
  });
  assert.equal(immutable.status, 400);
  assert.match((await immutable.json()).error, /fixed and cannot be edited/i);

  createdServices.push({ provider, service, key });
}

const gemini = createdServices.find((item) => item.provider.template === "gemini");
const groq = createdServices.find((item) => item.provider.template === "groq");
assert.ok(gemini && groq);

// OpenAI-style clients reach Gemini under /v1beta/openai, which needs bearer auth.
const geminiOpenAi = await fetch(base + "/api/forward/" + gemini.service.id + "/" + gemini.provider.host + "/v1beta/openai/chat/completions", {
  method: "POST",
  headers: { authorization: "Bearer " + gemini.key, "content-type": "application/json" },
  body: JSON.stringify({ model: "fixture-model", messages: [] }),
});
assert.equal(geminiOpenAi.status, 200, await geminiOpenAi.clone().text());
assertAuthEcho(JSON.parse(await geminiOpenAi.text()), { ...gemini.provider, authKind: "bearer" });

// Google's own clients use a "model:method" path and send the service key as x-goog-api-key.
const nativePath = "/v1beta/models/fixture-model:streamGenerateContent?alt=sse";
const nativeInit = (value) => ({ method: "POST", headers: { "x-goog-api-key": value, "content-type": "application/json" }, body: "{}" });
const geminiNative = await fetch(base + "/api/forward/" + gemini.service.id + "/" + gemini.provider.host + nativePath, nativeInit(gemini.key));
assert.equal(geminiNative.status, 200, await geminiNative.clone().text());
const geminiNativeEcho = JSON.parse(await geminiNative.text());
assert.equal(geminiNativeEcho.path, nativePath);
assertAuthEcho(geminiNativeEcho, gemini.provider);
const groqGoogleHeader = await fetch(base + "/api/forward/" + groq.service.id + "/" + groq.provider.host + "/openai/v1/chat/completions", nativeInit(groq.key));
assert.equal(groqGoogleHeader.status, 401);

async function transfer(source, destination) {
  return fetch(base + "/api/transfers", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ source, destination }),
  });
}

const geminiToBearer = await transfer(
  { service_id: gemini.service.id, service_key: gemini.key, host: gemini.provider.host, path: "/provider-transfer/gemini-source" },
  { service_id: groq.service.id, service_key: groq.key, host: groq.provider.host, path: "/provider-transfer/bearer-destination", method: "PUT" },
);
assert.equal(geminiToBearer.status, 200, await geminiToBearer.clone().text());
const geminiToBearerJson = await geminiToBearer.json();
assert.equal(geminiToBearerJson.ok, true);
assert.equal(geminiToBearerJson.bytes_transferred, 64 * 1024);
assert.match(geminiToBearerJson.sha256, /^[a-f0-9]{64}$/);

const bearerToGemini = await transfer(
  { service_id: groq.service.id, service_key: groq.key, host: groq.provider.host, path: "/provider-transfer/bearer-source" },
  { service_id: gemini.service.id, service_key: gemini.key, host: gemini.provider.host, path: "/provider-transfer/gemini-destination", method: "PUT" },
);
assert.equal(bearerToGemini.status, 200, await bearerToGemini.clone().text());
const bearerToGeminiJson = await bearerToGemini.json();
assert.equal(bearerToGeminiJson.ok, true);
assert.equal(bearerToGeminiJson.bytes_transferred, 64 * 1024);
assert.match(bearerToGeminiJson.sha256, /^[a-f0-9]{64}$/);

for (const item of createdServices) {
  psql(`UPDATE services SET type='direct' WHERE id='${item.service.id}'`);
  const invalidType = await request("/api/services/" + item.service.id + "/generate", { method: "POST" });
  assert.equal(invalidType.status, 409, item.provider.template + " generate must reject a changed service type");
  psql(`UPDATE services SET type='automation' WHERE id='${item.service.id}'`);
  psql(`UPDATE service_hosts SET host='example.com' WHERE service_id='${item.service.id}'`);
  const invalidConfig = await request("/api/services/" + item.service.id + "/generate", { method: "POST" });
  assert.equal(invalidConfig.status, 409, item.provider.template + " generate must reject an altered fixed host");
  const alteredForward = await fetch(base + "/api/forward/" + item.service.id + "/example.com/v1/models", {
    headers: { authorization: "Bearer " + item.key },
  });
  assert.equal(alteredForward.status, 403, item.provider.template + " forward must keep enforcing its fixed host even if the allowlist row changes");
  if (item.provider.template === "gemini") {
    const alteredTransfer = await transfer(
      { service_id: item.service.id, service_key: item.key, host: "example.com", path: "/provider-transfer/gemini-source" },
      { service_id: groq.service.id, service_key: groq.key, host: groq.provider.host, path: "/provider-transfer/bearer-destination", method: "PUT" },
    );
    assert.equal(alteredTransfer.status, 403, "Gemini transfer must keep enforcing its fixed host even if the allowlist row changes");
  }
  psql(`UPDATE service_hosts SET host='${item.provider.host}' WHERE service_id='${item.service.id}'`);
}

for (const item of createdServices) {
  const deleted = await request("/api/services/" + item.service.id, { method: "DELETE" });
  assert.equal(deleted.status, 200, await deleted.clone().text());
}
assert.equal(psql("SELECT count(*) FROM services WHERE automation_template IN ('gemini','groq','kilo','nvidia','instabox')"), "0");
assert.equal(psql("SELECT count(*) FROM proxies WHERE id='" + fixture.proxyId + "'"), "1");
assert.equal(psql("SELECT count(*) FROM secrets WHERE proxy_id='" + fixture.proxyId + "'"), "1");
console.log("PASS: Gemini, Groq, Kilo Code and NVIDIA automations create fixed services, generate API-only skills, inject provider-specific auth, redact the provider token, enforce hosts/immutability, support MCP API and provider transfers, reject command mode, and preserve proxy credentials.");

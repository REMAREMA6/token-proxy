// The Test button: one harmless request that shows whether the saved token works.
import { upstreamToken, OAuthError } from "@/lib/oauth";
import { applyAutomationAuthHeaders } from "@/lib/automation-templates";
import { isOracleHost, parseOracleCredential, signOracleRequest, OracleCredentialError } from "@/lib/oracle";

// Read-only checks by host. "probe" sends a request for a model that does not exist:
// a refused token answers 401 or 403, and nothing is ever generated or charged.
const PROBE = JSON.stringify({ model: "token-proxy-test", messages: [{ role: "user", content: "hi" }], max_tokens: 1 });
const CHECKS = {
  "api.github.com": { path: "/user" },
  "api.cloudflare.com": { path: "/client/v4/accounts?per_page=5" },
  "api.vercel.com": { path: "/v2/user" },
  "api.sanity.io": { path: "/v2021-06-07/projects" },
  "generativelanguage.googleapis.com": { path: "/v1beta/models" },
  "api.groq.com": { path: "/openai/v1/models" },
  "api.instabox.sh": { path: "/v1/machines" },
  "ai-gateway.kilo.ai": { path: "/api/v1/chat/completions", probe: true },
  "integrate.api.nvidia.com": { path: "/v1/chat/completions", probe: true },
};

const bad = (message) => ({ ok: false, message });

export async function testService(service) {
  if (!service.is_active) return bad("The proxy is paused. Switch it on, then test again.");
  if (service.automation_template === "ssh") return bad("SSH cannot be tested here: the user name is only given with each command.");
  if (!service.hosts.length) return bad("This service has no allowed host yet.");

  let credential;
  try { credential = await upstreamToken(service.proxy_id); }
  catch (error) {
    if (error instanceof OAuthError) return bad(error.message);
    return bad("The saved token could not be read. Replace the token.");
  }
  if (!credential) return bad("No token is saved. Replace the token.");
  if (credential.kind === "google") return { ok: true, message: "Working. Google accepted the saved connection." };

  let host = service.hosts[0];
  let check = CHECKS[host] || { path: "/" };
  let oracle = null;
  if (service.automation_template === "oracle") {
    try { oracle = parseOracleCredential(credential.token); }
    catch (error) {
      if (error instanceof OracleCredentialError) return bad("Oracle key is not valid: " + error.message);
      throw error;
    }
    host = "identity." + oracle.region + ".oraclecloud.com";
    if (!isOracleHost(host)) return bad("The region in the Oracle key is not valid.");
    check = { path: "/20160918/regions" };
  }

  const mock = process.env.CI === "true" && process.env.TEST_UPSTREAM_ORIGIN;
  const url = new URL(check.path, mock || "https://" + host);
  if (credential.teamId) url.searchParams.set("teamId", credential.teamId);
  const method = check.probe ? "POST" : "GET";
  const headers = new Headers({ accept: "application/json", "user-agent": "token-proxy-test" });
  if (check.probe) headers.set("content-type", "application/json");
  const body = check.probe ? Buffer.from(PROBE) : undefined;
  let status;
  try {
    if (oracle) signOracleRequest({ method, url, headers, body, credential: oracle });
    else applyAutomationAuthHeaders(headers, service.automation_template, credential.token, url.pathname);
    const res = await fetch(url, { method, headers, body, redirect: "manual", signal: AbortSignal.timeout(15000) });
    status = res.status;
    await res.body?.cancel().catch(() => {});
  } catch {
    return bad("Could not reach " + host + ".");
  }
  if (status === 401) return bad("Not working: " + host + " says the token is wrong or expired (401). Replace the token or reconnect.");
  if (status === 403) return bad("Not working: " + host + " refused (403). The token is missing a permission, or is blocked.");
  if (status >= 200 && status < 300) return { ok: true, message: "Working. " + host + " accepted the token." };
  if (check.probe && [400, 404, 422].includes(status)) return { ok: true, message: "Working. " + host + " accepted the token (nothing was generated)." };
  if (status === 429) return bad(host + " is rate limiting right now (429). Try again later.");
  return bad("Unclear: " + host + " answered " + status + " to the test request.");
}

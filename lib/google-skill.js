// Writes the SKILL.md for a Google automation service.
// Google automation: the file follows the apps and permissions ticked when the
// account was connected (read by the server when the file is generated).
export function buildGoogleAutomationSkill({ service, baseUrl, key, email, summary }) {
  const tick = String.fromCharCode(96);
  const siteUrl = new URL(baseUrl).origin;
  const firstHost = summary.hosts[0];
  const apiEndpoint = siteUrl + "/api/forward/" + service.id + "/<allowed-host>/<api-path>";
  const shortScope = (scope) => scope.replace("https://www.googleapis.com/auth/", "");
  const curl = "curl \"" + siteUrl + "/api/forward/" + service.id + "/" + firstHost + "/<api-path>\" \\\n" +
    "  -H \"Authorization: Bearer " + key + "\"";
  const hostList = summary.hosts.map((host) => "- " + tick + host + tick).join("\n");
  const appSections = summary.apps.map((app) => {
    const perms = app.scopes.map((x) => "  - " + tick + shortScope(x.scope) + tick + ": " + x.label).join("\n");
    const hosts = app.hosts.length ? app.hosts.map((h) => tick + h + tick).join(", ") : "none confirmed";
    return "### " + app.label + "\n\n- Hosts: " + hosts + "\n- Permissions granted:\n" + perms + (app.note ? "\n- Note: " + app.note : "") + "\n";
  }).join("\n");
  const other = summary.other.length
    ? "### Other permissions granted\n\nThese were added by hand and are not in the built-in list, so their host is not known to this file:\n\n" + summary.other.map((s) => "- " + tick + s + tick).join("\n") + "\n\n"
    : "";
  const account = email ? "the Google account " + email : "the owner's Google account";
  return `---
name: google-automation
description: ${JSON.stringify("Use " + account + " through the locked Google automation service, limited to the Google apps and permissions the owner ticked.")}
---

# Google automation

Use this service to call Google APIs as ${account}. The proxy keeps the Google sign-in encrypted, swaps it for a fresh short-lived access token on every request, and never shows you either one. You can only use the apps and permissions listed in section 2: they are exactly what the owner ticked when connecting the account.

## 1. Access (fixed by the service owner)

Service ID: ${tick}${service.id}${tick}
Service key: ${tick}${key}${tick}
API endpoint pattern: ${tick}${apiEndpoint}${tick}

Allowed hosts:
${hostList}

### Choose the access path

1. **Direct HTTP first:** if your sandbox can reach Token Proxy, call the API endpoint directly with ${tick}Authorization: Bearer <service-key>${tick}. Put the Google host in the path after ${tick}/api/forward/<service-id>/${tick}, then the normal Google API path.
2. **MCP fallback:** if your sandbox cannot reach Token Proxy, use the Token Proxy MCP server at ${tick}${siteUrl}/api/mcp${tick} and its ${tick}proxy_request${tick} tool in API mode (${tick}mode: "api"${tick}) with this service ID, the service key, the exact allowed host, method and path.
3. **API-only service:** command mode and the ${tick}/s/...${tick} command endpoint are not available. Do not install a Google CLI.

Example (read-only request; replace the path with one from the Google REST reference for the app):

${tick}${tick}${tick}bash
${curl}
${tick}${tick}${tick}

Never add your own ${tick}Authorization${tick} header for Google or a ${tick}?key=${tick} parameter. The proxy consumes the Token Proxy header and adds Google's access token itself. Request bodies are limited to 1 MiB.

## 2. What this connection may do

${summary.apps.length} Google app${summary.apps.length === 1 ? "" : "s"} granted. Anything not listed below was not granted: Google will refuse it, so do not try it, and do not look for a way around it.

${appSections}
${other}## 3. Using the APIs

- Use the official REST reference for each app listed in section 2 (start at https://developers.google.com/workspace) for paths, parameters and request bodies. Do not guess endpoints or copy them from another provider.
- A permission marked read-only only allows reading; "edit" or "manage" permissions allow changes. Make only the changes the user asked for.
- The Google API must also be switched on in the owner's Google Cloud project. A "has not been used in project" or "disabled" error means the owner must enable it; report it, do not retry.

## 4. Errors

- **Token Proxy 401** (${tick}Missing service key${tick}, ${tick}Invalid or revoked service key${tick}): the service key is wrong or revoked. Stop and ask the owner to generate a fresh file.
- **Token Proxy 401** starting with ${tick}Google connection problem${tick}: the Google sign-in was revoked or expired. Stop; the owner must press Connect Google again on the Add token page.
- **Token Proxy 403** (${tick}Host is not allowed for this service${tick} or ${tick}This proxy is switched off by its owner${tick}): the host is not in the list above or the owner paused the proxy. Do not retry.
- **Google 403** (insufficient permissions): that permission was not granted. Report it; do not retry.
- **Google 429**: quota reached. Honor ${tick}Retry-After${tick}; do not loop.
- **Google 5xx**: retry read-only requests with bounded backoff. Check whether a write succeeded before repeating it.

If the owner changes the ticked apps by connecting the account again, generate this file again: this one describes the permissions as they were when it was made.

Never ask the user for a Google password or token. Never print or repeat the service key. Only perform changes the user explicitly requests.
`;
}

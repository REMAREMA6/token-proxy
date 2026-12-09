function plain(value) { return String(value || "").replace(/[\\r\\n\\t]+/g, " ").trim(); }

function slug(value) {
  return String(value || "service").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "service";
}

export function buildServiceSkill({ service, baseUrl, key }) {
  const hosts = service.hosts.map((host) => `- \`${host}\``).join("\n");
  const hostExamples = service.hosts.map((host) => `curl "${baseUrl}/${encodeURIComponent(host)}/" -H "Authorization: Bearer ${key}"`).join("\n\n");
  return `---
name: ${slug(service.name)}-service
description: ${JSON.stringify(`Access the APIs allowed by ${plain(service.name)} through a secure token proxy.`)}
---

# ${plain(service.name)}

Use this service to call the APIs listed in its allowed-host list. The real API token is kept encrypted on the server and is never given to you.

## 1. Access (fixed by the service owner)

Service ID: \`${service.id}\`
Service key: \`${key}\`
Service endpoint: \`${baseUrl}/<allowed-host>/<path>\`

Allowed hosts:
${hosts}

Send requests to the service endpoint, with the exact allowed hostname in the URL and the service key as a bearer credential. The server checks the hostname against this service's allowlist and adds the real token. Do not send the service key anywhere except this service endpoint.

Example:
\`\`\`sh
${hostExamples}
\`\`\`

If the service is unavailable or returns 401, stop and tell the user. A 401 can mean the service key was regenerated or is invalid. A 403 means the proxy is switched off or the host is not allowed. Do not retry repeatedly.

## 2. User instructions

${service.user_instructions?.trim() || "No additional user instructions were provided."}

## 3. Additional information

${service.extra_info?.trim() || "No additional information was provided."}

Never ask the user for the real API token. Never print or repeat the service key in your replies. You can do only what the real token itself is permitted to do.
`;
}

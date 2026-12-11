export function buildSkill({ name, host, baseUrl, key }) {
  const slug = (name || "proxy")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "proxy";
  const base = new URL(baseUrl);
  const siteUrl = base.origin;
  const serviceId = base.pathname.split("/").filter(Boolean).pop() || "";
  const commandUrl = baseUrl + "/" + host;
  const apiUrl = siteUrl + "/api/forward/" + serviceId + "/" + host;
  const mcpUrl = siteUrl + "/api/mcp";
  return `---
name: ${slug}-proxy
description: Use this when you need to call ${host}. All requests go through a secure proxy. You never have the real token.
---

# ${name} (proxy for ${host})

This is a **proxy**. It works like the real API at \`https://${host}\`, but the real token is kept on the proxy's server and you never see it.

## Access selection

1. **Direct proxy access first:** If your sandbox can make network requests to this Token Proxy, call its HTTP endpoints directly. Do not use MCP when direct access works.
2. **MCP fallback:** If your sandbox cannot reach the proxy, use the Token Proxy MCP server at \`${mcpUrl}\` and its \`proxy_request\` tool.
3. Both access paths support **API requests and command requests**. Choose the access path based on network reachability, not on request type.

## Direct HTTP endpoints

- API requests: \`${apiUrl}/<api-path>\`. Use the normal HTTP method and put the service key in the Authorization Bearer header.
- Command requests: POST JSON to \`${commandUrl}\` with \`{"command":"<executable>","args":["arg1","arg2"]}\`. Use an executable and separate argument array, never a shell command string.

Example API request:

    curl "${apiUrl}/<api-path>" -H "Authorization: Bearer ${key}"

Example command request:

    curl -X POST "${commandUrl}" -H "Authorization: Bearer ${key}" -H "Content-Type: application/json" -d '{"command":"<approved-command>","args":["--version"]}'

## MCP fallback

Only when direct sandbox access to the proxy is unavailable, call \`proxy_request\` at \`${mcpUrl}\`:
- API: \`mode: "api"\` with \`method\`, \`path\`, and optional \`body\`.
- Command: \`mode: "command"\` with \`command\` and a separate string array of \`args\`.
- Supply \`service_id: "${serviceId}"\`, \`service_key: "${key}"\`, and \`host: "${host}"\`.

MCP is only an alternate transport to the same proxy. It is not a required intermediary and does not grant additional permissions. It also supports bounded binary chunks: upload with `body_base64` (maximum 512 KiB per call), or download with `binary: true` / an explicit `range` (maximum 512 KiB per response). Range downloads require upstream support. Larger uploads require the provider multipart/chunk API and `content_range`; MCP does not persist transfer sessions. Direct HTTP streaming remains preferred for whole large files.

## Rules

- Only send this key to this Token Proxy. Never send it to the upstream provider or any other host.
- The proxy only permits \`${host}\`.
- Never ask the user for the real token. You do not need it.
- Do not print or repeat the service key in replies.
- A 401 means the service key is wrong or was regenerated. A 403 may mean the proxy is switched off or the host is not allowed. Stop and explain; do not retry in a loop.
- You can do whatever the real token is allowed to do, nothing more.
`;
}
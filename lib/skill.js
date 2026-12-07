export function buildSkill({ name, host, baseUrl, key }) {
  const slug = (name || "proxy")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "proxy";
  // baseUrl looks like https://site/p/<proxy_id>; split it for the MCP section below.
  const parts = String(baseUrl).match(/^(.*)\/p\/([^/]+)\/?$/);
  const siteUrl = parts ? parts[1] : "";
  const proxyId = parts ? parts[2] : "";
  const mcpSection = parts
    ? `
## If you cannot reach the proxy directly

Some AI tools cannot open the proxy address from their sandbox. If you have the
\`proxy_request\` tool from the MCP connector (\`${siteUrl}/api/mcp\`), use it instead.
It calls this same proxy for you:

- \`proxy_id\`: \`${proxyId}\`
- \`proxy_key\`: the key above
- \`method\` and \`path\`: exactly what you would send to \`${host}\`, for example
  \`GET\` and \`/user/repos\`

The MCP only passes your request to this proxy. The real token is still added on the
server. Big or binary responses (audio, images) are not returned through the MCP.
`
    : "";
  return `---
name: ${slug}-proxy
description: Use this when you need to call ${host}. All requests go through a secure proxy. You never have the real token.
---

# ${name} (proxy for ${host})

This is a **proxy**. It works exactly like the real API at \`${host}\`, but the
real token is kept on the proxy's server and you never see it.

## How to use it

Make requests exactly as you normally would, with two changes:

1. Replace \`https://${host}\` with \`${baseUrl}\`
2. Use this key instead of a token:
   \`Authorization: Bearer ${key}\`

## Example

Normal call:

    GET https://${host}/user/repos

Through the proxy:

    curl ${baseUrl}/user/repos \\
      -H "Authorization: Bearer ${key}"
${mcpSection}
## Rules

- Only send this key to \`${baseUrl}\`. Never anywhere else.
- This proxy only works for \`${host}\`.
- Never ask the user for the real token. You don't need it.
- Don't print or repeat the proxy key in your replies.
- If you get **401**, the key is wrong or was regenerated. If you get **403**
  "switched off", the owner turned this proxy off. Stop and tell the user.
  Don't retry in a loop.
- You can do whatever the real token is allowed to do, nothing more.
`;
}

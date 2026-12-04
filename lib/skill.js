export function buildSkill({ name, host, baseUrl, key }) {
  const slug = (name || "proxy")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "proxy";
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

export function buildSshAutomationSkill({ service, baseUrl, key }) {
  const tick = String.fromCharCode(96);
  const slug = String(service.name || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "ssh-automation";
  const host = service.hosts[0];
  const siteUrl = new URL(baseUrl).origin;
  const endpoint = baseUrl + "/" + encodeURIComponent(host);
  const example = JSON.stringify({ command: "ssh", args: ["-p", "22", "<user>@" + host, "uname -a"] });
  return `---
name: ${slug}
description: ${JSON.stringify("Run shell commands on " + host + " over SSH through the owner's SSH automation service, without ever seeing the SSH key.")}
---

# ${service.name}

Use this service to run commands on the remote machine ${tick}${host}${tick} over SSH. The owner's SSH key is kept encrypted on the proxy. It is written to a temporary file for one command, used, and deleted. Never ask the user for the key, and never put it in command arguments.

## 1. Access (fixed by the service owner)

Service ID: ${tick}${service.id}${tick}
Service key: ${tick}${key}${tick}
Allowed host: ${tick}${host}${tick}
Command endpoint: ${tick}${endpoint}${tick}

### Choose the access path

1. **Direct proxy access first:** if your sandbox can reach this Token Proxy, POST to the command endpoint with the service key as a Bearer token.
2. **MCP fallback:** otherwise use the Token Proxy MCP server at ${tick}${siteUrl}/api/mcp${tick} and its ${tick}proxy_request${tick} tool with ${tick}mode: "command"${tick}, the service ID, the service key and ${tick}host: "${host}"${tick}. MCP is only another way to reach the same proxy.

This service runs only ${tick}ssh${tick} commands. API mode, transfers and other commands are rejected.

## 2. Request format

POST JSON to the command endpoint:

${tick}${tick}${tick}sh
curl -X POST "${endpoint}" -H "Authorization: Bearer ${key}" -H "Content-Type: application/json" -d '${example}'
${tick}${tick}${tick}

- ${tick}command${tick} is always ${tick}"ssh"${tick}.
- ${tick}args${tick} is: optional ${tick}"-p"${tick} and the port, then ${tick}"<user>@${host}"${tick}, then the remote command.
- The user name and port come from the owner. Ask for them if you do not have them. The host must be exactly ${tick}${host}${tick}.
- The remote command words are joined with spaces and run by the remote shell, so pipes, ${tick}&&${tick}, redirects and quotes work on the remote machine. Put a whole command in one string, for example ${tick}"cd app && ls -la"${tick}. It cannot start with a dash.
- The proxy adds every ssh option itself. You cannot add options, use another key or reach another host.

## 3. Limits and how to work with them

- Each request runs at most 10 minutes and returns at most 512 KiB of output. Output is returned as ${tick}exit_code${tick}, ${tick}stdout${tick} and ${tick}stderr${tick}.
- There is no keyboard input. Commands that ask questions fail, so use non-interactive flags.
- For anything long, start it in the background and return at once, then check on it with later requests:
  - start: ${tick}setsid nohup <command> > ~/job.log 2>&1 < /dev/null &${tick}
  - check: ${tick}tail -n 50 ~/job.log${tick} and ${tick}ps aux | grep <name>${tick}
- Every request makes a new SSH connection from a fresh temporary directory. The remote machine keeps its own files and processes between requests.
- This service gives a command line only. Port forwarding, scp and sftp are not available. Move files by running commands on the remote machine, for example ${tick}curl -O <url>${tick}.

## 4. Errors

- ${tick}exit_code: 2${tick} with a message: the proxy rejected the request shape (wrong host, bad port, not the ssh command). Fix the request.
- ${tick}exit_code: 255${tick}: SSH could not connect or log in. ${tick}Permission denied (publickey)${tick} means the remote machine does not accept this key. Ask the owner to add the matching public key on that machine and to switch SSH on there. ${tick}Connection timed out${tick} or ${tick}refused${tick} means the host or port is wrong or SSH is off. Do not retry repeatedly.
- A 401 means the service key is missing, invalid or revoked. A 403 means the proxy is switched off or the host is not allowed.
- Any other exit code is the remote command's own exit code.

Never expose the service key or the SSH key. Only run commands the user asked for. Before commands that delete data, stop services or change system settings, confirm with the user.
`;
}

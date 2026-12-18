// Built-in SSH automation service.
//
// The saved token is an OpenSSH key file. The proxy writes it to a temporary file that exists only
// for one command, builds the ssh command itself, and only lets it reach the service's allowed host.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

export class SshRequestError extends Error {}

// Values that must never leave the proxy in command output or returned files.
export function sshSecrets(token) {
  const text = String(token || "");
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter((line) => line.length >= 16);
  return [text, text.trim(), ...lines];
}

function keyFileText(token) {
  const text = String(token || "").replace(/\r\n/g, "\n").trim() + "\n";
  if (!text.includes("OPENSSH") || text.split("\n").length < 4) {
    throw new SshRequestError("The saved token is not an SSH key file. Add it again with the SSH key file option on the Add token page.");
  }
  return text;
}

// Request shape: command "ssh", args ["-p", "<port>"] (optional), "<user>@<host>", then the remote command.
// Everything else is fixed here, so the agent cannot add ssh options or reach any other host.
export async function prepareSsh({ command, args, token, host, cwd }) {
  if (command !== "ssh") {
    throw new SshRequestError('This service only runs the ssh command. Use command "ssh" with args ["-p","<port>","<user>@' + host + '","<remote command>"].');
  }
  let index = 0;
  let port = "22";
  if (args[0] === "-p") { port = args[1] || ""; index = 2; }
  if (!/^[0-9]{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535) throw new SshRequestError("The port must be a number from 1 to 65535.");
  const target = args[index] || "";
  const match = /^([A-Za-z0-9._-]{1,64})@(.+)$/.exec(target);
  if (!match || match[2].toLowerCase() !== host) throw new SshRequestError("The target must be <user>@" + host + " (the allowed host of this service).");
  const remote = args.slice(index + 1);
  if (!remote.length) throw new SshRequestError("Add the remote command after the target.");
  if (remote[0].startsWith("-")) throw new SshRequestError("The remote command cannot start with a dash.");

  const keyText = keyFileText(token);
  const dir = path.join(cwd, ".ssh");
  await mkdir(dir, { mode: 0o700 });
  const keyFile = path.join(dir, "id_key");
  await writeFile(keyFile, keyText, { mode: 0o600 });
  return {
    command: "ssh",
    args: [
      "-i", keyFile, "-p", port,
      "-o", "IdentitiesOnly=yes", "-o", "BatchMode=yes", "-o", "StrictHostKeyChecking=accept-new",
      "-o", "UserKnownHostsFile=" + path.join(dir, "known_hosts"),
      "-o", "ConnectTimeout=20", "-o", "ServerAliveInterval=15", "-o", "LogLevel=ERROR",
      target, remote.join(" "),
    ],
  };
}

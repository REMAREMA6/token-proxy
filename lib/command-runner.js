import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const TIMEOUT_MS = 30_000;
const MAX_OUTPUT_BYTES = 512 * 1024;
const MAX_RETURN_CHARS = 60_000;

function scrub(value, token) {
  return token ? value.split(token).join("[REDACTED]").slice(0, MAX_RETURN_CHARS) : value.slice(0, MAX_RETURN_CHARS);
}

export function validateCommandRequest(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return "Request body must be an object.";
  if (Object.keys(value).some((key) => !["command", "args"].includes(key))) return "Unexpected command field.";
  if (typeof value.command !== "string" || !value.command.trim() || value.command.length > 256 || value.command.includes("\0")) return "A valid command is required.";
  if (!Array.isArray(value.args) || value.args.length > 100) return "Args must be an array of at most 100 items.";
  if (value.args.some((arg) => typeof arg !== "string" || arg.length > 4096 || arg.includes("\0"))) return "Each argument must be a string of at most 4096 characters.";
  return null;
}

export async function runCommand({ command, args, token, host }, options = {}) {
  if (typeof token !== "string" || !token) throw new Error("Proxy token is unavailable.");
  const spawnImpl = options.spawnImpl || spawn;
  const makeTemp = options.mkdtempImpl || mkdtemp;
  const removeTemp = options.rmImpl || rm;
  const cwd = await makeTemp(path.join(tmpdir(), "token-proxy-command-"));
  try {
    return await new Promise((resolve, reject) => {
      const child = spawnImpl(command, args, {
        cwd, shell: false, windowsHide: true, stdio: ["ignore", "pipe", "pipe"],
        env: {
          PATH: process.env.PATH || "/usr/local/bin:/usr/bin:/bin",
          HOME: cwd, TMPDIR: cwd, NO_COLOR: "1",
          TOKEN: token, GH_TOKEN: token, GITHUB_TOKEN: token,
          SANITY_AUTH_TOKEN: token,
          CLOUDFLARE_API_TOKEN: token,
          PROXY_ALLOWED_HOST: host,
          GH_HOST: "github.com", GH_PROMPT_DISABLED: "1", GH_PAGER: "cat", GIT_TERMINAL_PROMPT: "0",
        },
      });
      let stdout = "", stderr = "", bytes = 0, settled = false, timedOut = false, overflow = false;
      const finish = (fn, result) => { if (settled) return; settled = true; clearTimeout(timer); fn(result); };
      const collect = (target) => (chunk) => {
        bytes += Buffer.byteLength(chunk);
        if (bytes > MAX_OUTPUT_BYTES) { overflow = true; child.kill("SIGKILL"); return; }
        if (target === "stdout") stdout += chunk.toString(); else stderr += chunk.toString();
      };
      child.stdout.on("data", collect("stdout"));
      child.stderr.on("data", collect("stderr"));
      const timer = setTimeout(() => { timedOut = true; child.kill("SIGKILL"); }, TIMEOUT_MS);
      child.once("error", (error) => finish(reject, new Error("Could not start command: " + error.message)));
      child.once("close", (code, signal) => {
        if (timedOut) return finish(resolve, { exit_code: 124, stdout: scrub(stdout, token), stderr: "Command timed out." });
        if (overflow) return finish(resolve, { exit_code: 125, stdout: scrub(stdout, token), stderr: "Command output exceeded the 512 KB execution limit." });
        finish(resolve, {
          exit_code: Number.isInteger(code) ? code : 1,
          stdout: scrub(stdout, token),
          stderr: scrub(stderr || (signal ? `Process terminated (${signal}).` : ""), token),
        });
      });
    });
  } finally {
    await removeTemp(cwd, { recursive: true, force: true }).catch(() => {});
  }
}

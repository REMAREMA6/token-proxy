import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const TIMEOUT_MS = 30_000;
const MAX_OUTPUT_BYTES = 512 * 1024;
const MAX_RETURN_CHARS = 60_000;

function validateArgs(args) {
  if (!Array.isArray(args) || args.length < 1 || args.length > 100) {
    throw new Error("Supply between 1 and 100 GitHub CLI arguments.");
  }
  for (const arg of args) {
    if (typeof arg !== "string" || arg.length < 1 || arg.length > 4096 || arg.includes("\0")) {
      throw new Error("Each GitHub CLI argument must be a non-empty string of at most 4096 characters.");
    }
    if (/^--hostname(?:=|$)/i.test(arg) || /^--config(?:=|$)/i.test(arg)) {
      throw new Error("Overriding the GitHub host or CLI configuration is not allowed.");
    }
    if (arg === "--show-token") {
      throw new Error("Token-display options are not allowed.");
    }
  }
  if (args.includes("extension")) {
    throw new Error("GitHub CLI extensions are not allowed to run inside the token proxy.");
  }
  if (args.some((arg, index) => arg === "auth" && args[index + 1] === "token")) {
    throw new Error("The proxy does not allow commands that print the stored authentication token.");
  }
}

function scrub(value, token) {
  return value.split(token).join("[REDACTED]").slice(0, MAX_RETURN_CHARS);
}

export async function runGhCommand(args, token, options = {}) {
  validateArgs(args);
  if (typeof token !== "string" || token.length === 0) throw new Error("GitHub token is unavailable.");

  const spawnImpl = options.spawnImpl || spawn;
  const makeTemp = options.mkdtempImpl || mkdtemp;
  const removeTemp = options.rmImpl || rm;
  const cwd = await makeTemp(path.join(tmpdir(), "token-proxy-gh-"));

  try {
    return await new Promise((resolve, reject) => {
      const child = spawnImpl("gh", args, {
        cwd,
        shell: false,
        windowsHide: true,
        stdio: ["ignore", "pipe", "pipe"],
        env: {
          PATH: "/usr/local/bin:/usr/bin:/bin",
          HOME: cwd,
          GH_CONFIG_DIR: path.join(cwd, ".config", "gh"),
          GH_HOST: "github.com",
          GH_TOKEN: token,
          GH_PROMPT_DISABLED: "1",
          GH_PAGER: "cat",
          GIT_TERMINAL_PROMPT: "0",
          NO_COLOR: "1",
        },
      });

      let stdout = "";
      let stderr = "";
      let outputBytes = 0;
      let settled = false;
      let timedOut = false;
      let overflow = false;
      const finish = (fn, value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        fn(value);
      };
      const collect = (target) => (chunk) => {
        outputBytes += Buffer.byteLength(chunk);
        if (outputBytes > MAX_OUTPUT_BYTES) {
          overflow = true;
          child.kill("SIGKILL");
          return;
        }
        if (target === "stdout") stdout += chunk.toString();
        else stderr += chunk.toString();
      };

      child.stdout.on("data", collect("stdout"));
      child.stderr.on("data", collect("stderr"));
      const timer = setTimeout(() => {
        timedOut = true;
        child.kill("SIGKILL");
      }, TIMEOUT_MS);
      child.once("error", (error) => finish(reject, new Error(`Could not start GitHub CLI: ${error.message}`)));
      child.once("close", (code, signal) => {
        if (timedOut) {
          finish(resolve, { exit_code: 124, stdout: scrub(stdout, token), stderr: "GitHub CLI command timed out." });
          return;
        }
        if (overflow) {
          finish(resolve, { exit_code: 125, stdout: scrub(stdout, token), stderr: "Command output exceeded the 512 KB execution limit." });
          return;
        }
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

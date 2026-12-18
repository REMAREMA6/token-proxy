import { spawn } from "node:child_process";
import { createReadStream, createWriteStream } from "node:fs";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { readdir, writeFile, stat, mkdtemp, rm, unlink, rename } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { OracleCredentialError, oracleCliEnv, oracleSecrets, parseOracleCredential } from "./oracle.js";
import { SshRequestError, prepareSsh, sshSecrets } from "./ssh.js";

const TIMEOUT_MS = 10 * 60_000;
const MAX_ARCHIVE_BYTES = 512 * 1024 * 1024;
const MAX_WORKSPACE_BYTES = 1024 * 1024 * 1024;
const MAX_OUTPUT_BYTES = 512 * 1024;
const MAX_RETURN_CHARS = 60_000;

// secrets: one token string, or a list of secret strings (Oracle: saved text, private key, pass phrase).
function secretList(secrets) {
  return (Array.isArray(secrets) ? secrets : [secrets]).filter((value) => typeof value === "string" && value.length > 0)
    .sort((a, b) => b.length - a.length);
}
function scrub(value, secrets) {
  let out = value;
  for (const secret of secretList(secrets)) out = out.split(secret).join("[REDACTED]");
  return out.slice(0, MAX_RETURN_CHARS);
}

export function validateCommandRequest(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return "Request body must be an object.";
  if (Object.keys(value).some((key) => !["command", "args", "return_files"].includes(key))) return "Unexpected command field.";
  if (typeof value.command !== "string" || !value.command.trim() || value.command.length > 256 || value.command.includes("\0")) return "A valid command is required.";
  if (!Array.isArray(value.args) || value.args.length > 100) return "Args must be an array of at most 100 items.";
  if (value.args.some((arg) => typeof arg !== "string" || arg.length > 4096 || arg.includes("\0"))) return "Each argument must be a string of at most 4096 characters.";
  if (value.return_files !== undefined && typeof value.return_files !== "boolean") return "return_files must be true or false.";
  return null;
}

async function scrubWorkspace(root, secrets) {
  const files = [];
  let workspaceBytes = 0;
  async function collect(dir) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) { await collect(full); continue; }
      if (!entry.isFile()) continue;
      const info = await stat(full);
      workspaceBytes += info.size;
      if (workspaceBytes > MAX_WORKSPACE_BYTES) throw new RangeError("Command workspace exceeds the 1 GiB return limit.");
      files.push({ full, name: entry.name, mode: info.mode });
    }
  }
  await collect(root);
  for (const file of files) {
    if (file.name === ".netrc" || file.name === ".git-credentials" || file.full.endsWith("/.config/gh/hosts.yml")) {
      await writeFile(file.full, "", { mode: 0o600 });
      continue;
    }
    for (const secret of secretList(secrets)) await scrubFile(file, Buffer.from(secret));
  }
}

async function scrubFile(file, tokenBytes) {
  const temporary = file.full + ".scrub-" + randomBytes(6).toString("hex");
  let carry = Buffer.alloc(0);
  const scrubber = new Transform({
    transform(chunk, _encoding, callback) {
      const data = Buffer.concat([carry, chunk]);
      const safeEnd = Math.max(0, data.length - tokenBytes.length + 1);
      const output = [];
      let offset = 0;
      while (offset < safeEnd) {
        const match = data.indexOf(tokenBytes, offset);
        if (match === -1 || match >= safeEnd) break;
        output.push(data.subarray(offset, match), Buffer.from("[REDACTED]"));
        offset = match + tokenBytes.length;
      }
      output.push(data.subarray(offset, safeEnd));
      carry = data.subarray(Math.max(safeEnd, offset));
      callback(null, Buffer.concat(output));
    },
    flush(callback) {
      const output = [];
      let offset = 0;
      while (true) {
        const match = carry.indexOf(tokenBytes, offset);
        if (match === -1) break;
        output.push(carry.subarray(offset, match), Buffer.from("[REDACTED]"));
        offset = match + tokenBytes.length;
      }
      output.push(carry.subarray(offset));
      callback(null, Buffer.concat(output));
    },
  });
  try {
    await pipeline(createReadStream(file.full), scrubber, createWriteStream(temporary, { flags: "wx", mode: file.mode }));
    await rename(temporary, file.full);
  } catch (error) {
    await unlink(temporary).catch(() => {});
    throw error;
  }
}

async function createArchive(root) {
  const archivePath = path.join(tmpdir(), "token-proxy-" + randomBytes(16).toString("hex") + ".tar.gz");
  const child = spawn("tar", ["-czf", "-", "-C", root, "."], { shell: false, stdio: ["ignore", "pipe", "ignore"] });
  let bytes = 0;
  const limit = new Transform({
    transform(chunk, _encoding, callback) {
      bytes += chunk.length;
      if (bytes > MAX_ARCHIVE_BYTES) callback(new RangeError("Command file archive exceeds the 512 MiB return limit."));
      else callback(null, chunk);
    },
  });
  try {
    await Promise.all([
      pipeline(child.stdout, limit, createWriteStream(archivePath, { flags: "wx", mode: 0o600 })),
      new Promise((resolve, reject) => {
        child.once("error", reject);
        child.once("close", (code) => code === 0 ? resolve() : reject(new Error("Could not package command files.")));
      }),
    ]);
    return { archivePath, archiveBytes: bytes };
  } catch (error) {
    child.kill("SIGKILL");
    await unlink(archivePath).catch(() => {});
    throw error;
  }
}

function commandEnv({ token, host, template }) {
  const base = {
    PATH: process.env.PATH || "/usr/local/bin:/usr/bin:/bin",
    NO_COLOR: "1",
    PROXY_ALLOWED_HOST: host,
  };
  if (template === "oracle") {
    // The saved text holds several values; give the OCI CLI only what it reads.
    const credential = parseOracleCredential(token);
    return { env: { ...base, ...oracleCliEnv(credential) }, secrets: [token, ...oracleSecrets(credential)] };
  }
  if (template === "ssh") {
    // No token variables: the key is written to a temporary file by prepareSsh.
    return { env: base, secrets: sshSecrets(token) };
  }
  return {
    env: {
      ...base,
      TOKEN: token, GH_TOKEN: token, GITHUB_TOKEN: token,
      SANITY_AUTH_TOKEN: token,
      CLOUDFLARE_API_TOKEN: token,
      GH_HOST: "github.com", GH_PROMPT_DISABLED: "1", GH_PAGER: "cat", GIT_TERMINAL_PROMPT: "0",
    },
    secrets: [token],
  };
}

export async function runCommand({ command, args, token, host, template = "custom", return_files: returnFiles = false }, options = {}) {
  if (typeof token !== "string" || !token) throw new Error("Proxy token is unavailable.");
  let prepared;
  try {
    prepared = commandEnv({ token, host, template });
  } catch (error) {
    if (error instanceof OracleCredentialError) return { exit_code: 2, stdout: "", stderr: "Oracle credential is not valid: " + error.message };
    throw error;
  }
  const secrets = prepared.secrets;
  const spawnImpl = options.spawnImpl || spawn;
  const makeTemp = options.mkdtempImpl || mkdtemp;
  const removeTemp = options.rmImpl || rm;
  const cwd = await makeTemp(path.join(tmpdir(), "token-proxy-command-"));
  try {
    let runCommandName = command, runArgs = args;
    if (template === "ssh") {
      try {
        const ssh = await prepareSsh({ command, args, token, host, cwd });
        runCommandName = ssh.command; runArgs = ssh.args;
      } catch (error) {
        if (error instanceof SshRequestError) return { exit_code: 2, stdout: "", stderr: error.message };
        throw error;
      }
    }
    return await new Promise((resolve, reject) => {
      const child = spawnImpl(runCommandName, runArgs, {
        cwd, shell: false, windowsHide: true, stdio: ["ignore", "pipe", "pipe"],
        env: { ...prepared.env, HOME: cwd, TMPDIR: cwd },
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
        if (timedOut) return finish(resolve, { exit_code: 124, stdout: scrub(stdout, secrets), stderr: "Command timed out." });
        if (overflow) return finish(resolve, { exit_code: 125, stdout: scrub(stdout, secrets), stderr: "Command output exceeded the 512 KB execution limit." });
        finish(resolve, {
          exit_code: Number.isInteger(code) ? code : 1,
          stdout: scrub(stdout, secrets),
          stderr: scrub(stderr || (signal ? `Process terminated (${signal}).` : ""), secrets),
        });
      });
    }).then(async (result) => {
      if (!returnFiles || result.exit_code !== 0) return result;
      try {
        await scrubWorkspace(cwd, secrets);
        const archive = await createArchive(cwd);
        return { ...result, archive_path: archive.archivePath, archive_bytes: archive.archiveBytes };
      } catch (error) {
        return { ...result, exit_code: 125, stderr: scrub(error.message, secrets) };
      }
    });
  } finally {
    await removeTemp(cwd, { recursive: true, force: true }).catch(() => {});
  }
}

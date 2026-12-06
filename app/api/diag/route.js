import { spawnSync } from "node:child_process";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// TEMPORARY test route: reports whether this runtime could run `gh codespace ssh`
// (which needs an `ssh` program). Returns no secrets. Delete after the test.
function probe(cmd, args) {
  const r = spawnSync(cmd, args, { encoding: "utf8", timeout: 5000 });
  if (r.error) return { found: false, error: r.error.code || "error" };
  return { found: true, firstLine: String(r.stdout || r.stderr || "").split("\n")[0].slice(0, 200) };
}

export async function GET() {
  return Response.json({
    node: process.version,
    platform: process.platform,
    arch: process.arch,
    ssh: probe("ssh", ["-V"]),
    shellLookup: probe("sh", ["-c", "command -v ssh || echo no-ssh; command -v git || echo no-git"]),
    tmpWritable: probe("sh", ["-c", "touch /tmp/.t && echo yes || echo no"]),
  });
}

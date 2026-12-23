"""One-off: adds request logging to the proxy routes, then removes itself and its workflow."""
import os, sys

def edit(path, pairs):
    s = open(path).read()
    for old, new in pairs:
        if s.count(old) != 1:
            sys.exit(f"anchor not found exactly once in {path}: {old[:60]!r}")
        s = s.replace(old, new, 1)
    open(path, "w").write(s)

FWD = "app/api/forward/[serviceId]/[host]/[[...rest]]/route.js"
CMD = "app/s/[serviceId]/[host]/[[...rest]]/route.js"
MCP = "app/api/mcp/route.js"

ERR_OLD = "  return Response.json({ error: message }, { status, headers });"
ERR_NEW = "  return markReason(Response.json({ error: message }, { status, headers }), message);"

def span(path, start, end):
    s = open(path).read()
    i = s.index(start); j = s.index(end)
    return s[i:j]

# ---------- forward
old = span(FWD, "async function handle(req, ctx) {", "export const GET = handle;")
new = '''async function handle(req, ctx) {
  const started = Date.now();
  let res;
  let thrown;
  try { res = await run(req, ctx); }
  catch (error) {
    thrown = error;
    console.error("service API proxy error:", error?.message || error);
    res = err(503, "Service temporarily unavailable", { "retry-after": "10" });
  }
  try {
    const p = await ctx.params;
    const rest = Array.isArray(p?.rest) ? "/" + p.rest.join("/") : "";
    logRequest({
      route: "forward", serviceId: p?.serviceId, host: p?.host, method: req.method,
      path: pathOnly(rest), queryChars: (new URL(req.url).search || "").length,
      transfer: req.headers.get(TRANSFER_HEADER) === "stream",
      ...outcome(res), ...(thrown ? { exception: String(thrown?.message || thrown).slice(0, 200) } : {}),
      ms: Date.now() - started,
    });
  } catch {}
  return res;
}
'''
edit(FWD, [
  ('import { applyAutomationAuthHeaders', 'import { logRequest, markReason, outcome, pathOnly } from "@/lib/reqlog";\nimport { applyAutomationAuthHeaders'),
  (ERR_OLD, ERR_NEW),
  (old, new),
])

# ---------- command route
old = span(CMD, "async function handle(req, ctx) {", "export { handle as POST };")
new = '''async function handle(req, ctx) {
  const started = Date.now();
  let res;
  let thrown;
  if (req.method !== "POST") res = err(405, "Use POST to submit a command", { allow: "POST" });
  else {
    try { res = await run(req, ctx); }
    catch (error) {
      thrown = error;
      console.error("service proxy error:", error?.message || error);
      res = err(503, "Service temporarily unavailable", { "retry-after": "10" });
    }
  }
  try {
    const p = await ctx.params;
    logRequest({
      route: "command", serviceId: p?.serviceId, host: p?.host, method: req.method,
      ...outcome(res), ...(thrown ? { exception: String(thrown?.message || thrown).slice(0, 200) } : {}),
      ms: Date.now() - started,
    });
  } catch {}
  return res;
}
'''
edit(CMD, [
  ('import { isOracleHost }', 'import { logRequest, markReason, outcome } from "@/lib/reqlog";\nimport { isOracleHost }'),
  (ERR_OLD, ERR_NEW),
  (old, new),
])

# ---------- MCP
s = open(MCP).read()
i = s.index("export async function POST(req) {")
j = s.index("// No server-initiated streams")
body = s[i:j]
assert body.count("export async function POST(req) {\n  let payload;") == 1
assert body.count("    payload = JSON.parse(raw);") == 1
body = body.replace("export async function POST(req) {\n  let payload;", "async function post(req, info) {\n  let payload;", 1)
body = body.replace("    payload = JSON.parse(raw);", "    payload = JSON.parse(raw);\n    info.payload = payload;", 1)
wrapper = '''
function describeCall(payload) {
  const m = Array.isArray(payload) ? payload[0] : payload;
  const a = m?.params?.arguments || {};
  // Routing fields only. Nothing secret and no request content is ever logged.
  return {
    rpc: m?.method, mode: a.mode, serviceId: a.service_id, host: a.host,
    method: a.method, path: typeof a.path === "string" ? pathOnly(a.path) : undefined,
    command: a.command,
  };
}
export async function POST(req) {
  const started = Date.now();
  const info = {};
  const res = await post(req, info);
  logRequest({ route: "mcp", ...describeCall(info.payload), status: res.status, ms: Date.now() - started });
  return res;
}

'''
s = 'import { logRequest, pathOnly } from "@/lib/reqlog";\n' + s[:i] + body.rstrip() + "\n" + wrapper + s[j:]
open(MCP, "w").write(s)

# ---------- remove the scaffolding
for p in ("scripts/apply_logging.py", ".github/workflows/apply-logging.yml"):
    os.remove(p)
print("request logging applied")

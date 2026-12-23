// One log line per request, written to stdout so it shows in Render's Logs tab.
// Never log keys, tokens, headers or bodies. Query strings are dropped (length only).
export function pathOnly(p) {
  const s = String(p ?? "");
  const q = s.indexOf("?");
  return (q === -1 ? s : s.slice(0, q)).slice(0, 200);
}

// err() responses are created by the proxy itself; mark them so the log can tell
// "the proxy refused this" apart from "the upstream API answered with an error".
export function markReason(res, reason) {
  try { res.__reason = reason; } catch {}
  return res;
}

export function logRequest(fields) {
  try {
    console.log("[req] " + JSON.stringify({ ts: new Date().toISOString(), ...fields }));
  } catch {}
}

export function outcome(res) {
  if (!res) return {};
  const out = { status: res.status };
  if (res.__reason) { out.by = "proxy"; out.reason = res.__reason; }
  else if (res.status >= 400) out.by = "upstream";
  return out;
}

"use client";
import { useState } from "react";
import { logoutNow } from "@/lib/client-auth";
import { OAUTH_PROVIDERS } from "@/lib/oauth-providers";

// Replace a pasted token, or reconnect a connected account. Services and keys stay.
export default function TokenAccess({ id, kind }) {
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  if (kind === "google") return <div className="control"><div><strong>Google connection</strong><p>Connect the same Google account again to renew it.</p></div><a className="btn" href="/new">Reconnect</a></div>;
  if (OAUTH_PROVIDERS[kind]) return <div className="control"><div><strong>{OAUTH_PROVIDERS[kind].label} connection</strong><p>Sign in again to renew it. Services and keys stay as they are.</p></div><a className="btn" href={`/api/oauth/${kind}/start?proxy=${id}`}>Reconnect</a></div>;

  async function save(payload) {
    setBusy(true); setError(""); setDone("");
    try {
      const response = await fetch(`/api/proxies/${id}/token`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ value: payload }) });
      if (response.status === 401) { logoutNow(); return; }
      if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || "Could not replace the token. Try again.");
      setValue(""); setDone("Token replaced. Services and keys are unchanged.");
    } catch (err) { setError(err.message || "Network error."); }
    finally { setBusy(false); }
  }
  async function readFile(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 16 * 1024) { setError("That file is too large to be a key."); return; }
    setValue((await file.text()).replace(/\r\n/g, "\n").trim() + "\n"); setError("");
  }

  return <form onSubmit={(e) => { e.preventDefault(); save(value); }}>
    <div className="field"><label htmlFor="new-token">New token <span>Replaces the saved one</span></label>
      <input id="new-token" type="password" value={value.includes("\n") ? "" : value} onChange={(e) => setValue(e.target.value)} autoComplete="off" placeholder={value.includes("\n") ? "Key file loaded" : "Paste the new token"} />
      <p>Services and their keys stay as they are.</p></div>
    <details className="more"><summary>The saved value is a key file (SSH or Oracle)</summary>
      <div className="field"><label htmlFor="new-file">Key file</label><input id="new-file" type="file" onChange={readFile} /><p>For Oracle, choose a text file holding the configuration preview followed by the private key.</p></div>
    </details>
    <div className="actions"><span className="muted" role="status">{done}</span><button className="btn btn-primary" disabled={busy || !value.trim()}>{busy ? "Saving…" : "Replace token"}</button></div>
    {error ? <p className="error-text" role="alert">{error}</p> : null}
  </form>;
}

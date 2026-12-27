"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { logoutNow } from "@/lib/client-auth";
import { downloadText } from "@/lib/download";

export default function ServiceActions({ service, keys = [] }) {
  const router = useRouter();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [result, setResult] = useState(null);
  const [name, setName] = useState("");

  async function call(what, url, options) {
    setBusy(what); setError(""); setStatus("");
    try {
      const response = await fetch(url, options);
      if (response.status === 401) { logoutNow(); return null; }
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || "That did not work. Try again.");
      }
      return response;
    } catch (err) { setError(err.message || "Network error. Check your connection and try again."); return null; }
    finally { setBusy(""); }
  }
  async function generate(event) {
    event.preventDefault();
    const response = await call("generate", `/api/services/${service.id}/generate`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name }) });
    if (!response) return;
    const file = response.headers.get("content-disposition")?.match(/filename="([^"]+)"/)?.[1] || "SKILL.md";
    downloadText(file, await response.text());
    setStatus(`Downloaded ${file}.`);
    router.refresh();
  }
  async function test() {
    setResult(null);
    const response = await call("test", `/api/services/${service.id}/test`, { method: "POST" });
    if (response) setResult(await response.json());
  }
  async function revoke(key) {
    if (!confirm(`Revoke the key "${key.name}"? Whatever uses it stops working immediately.`)) return;
    if (await call("revoke", `/api/services/${service.id}/keys/${key.id}`, { method: "DELETE" })) { setStatus(`Key "${key.name}" revoked.`); router.refresh(); }
  }
  async function remove() {
    if (!confirm("Delete this service? Its keys and allowed hosts will stop working. The connected proxy and token will remain.")) return;
    if (await call("delete", `/api/services/${service.id}`, { method: "DELETE" })) window.location.href = "/services";
  }

  return <div>
    <div className="control">
      <div><strong>Check the token</strong><p>Sends one read-only request to the provider.</p></div>
      <button type="button" className="btn" onClick={test} disabled={Boolean(busy)}>{busy === "test" ? "Testing…" : "Test"}</button>
    </div>
    <div role="status">{result ? <p className={result.ok ? "note good" : "note bad"}>{result.message}</p> : null}</div>

    <form onSubmit={generate}>
      <div className="field">
        <label htmlFor="key-name">Who is this file for? <span>Optional</span></label>
        <input id="key-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="Claude, OpenCode, my laptop…" />
        <p>Each name has its own key. Generating again with the same name replaces only that key.</p>
      </div>
      <div className="actions"><button className="btn btn-primary" disabled={Boolean(busy)}>{busy === "generate" ? "Generating…" : "Generate SKILL.md"}</button></div>
    </form>

    <h3 className="subhead">Active keys</h3>
    {keys.length ? keys.map((key) => <div className="control" key={key.id}>
      <div><strong>{key.name}</strong><p><code>{key.prefix}…</code> · made {key.created} · last used {key.used}</p></div>
      <button type="button" className="btn btn-danger" onClick={() => revoke(key)} disabled={Boolean(busy)} aria-label={`Revoke ${key.name}`}>Revoke</button>
    </div>) : <p className="muted">No keys yet. Generate a file to make one.</p>}

    <div className="actions"><span className="muted" role="status">{status}</span><button type="button" className="btn btn-danger" onClick={remove} disabled={Boolean(busy)}>Delete service</button></div>
    {error ? <p className="error-text" role="alert">{error}</p> : null}
  </div>;
}

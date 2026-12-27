"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { logoutNow } from "@/lib/client-auth";
import CopyButton from "@/components/CopyButton";

export default function ConnectionCard({ id, label, info, saved, callback }) {
  const router = useRouter();
  const [clientId, setClientId] = useState(saved?.id || "");
  const [secret, setSecret] = useState("");
  const [extra, setExtra] = useState(saved?.extra || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const ready = !info.needsClient || Boolean(saved);

  async function send(method, body) {
    setBusy(true); setError(""); setStatus("");
    try {
      const response = await fetch(`/api/oauth/clients/${id}`, { method, headers: body ? { "content-type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined });
      if (response.status === 401) { logoutNow(); return; }
      if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || "Could not save. Try again.");
      setSecret(""); setStatus(method === "PUT" ? "Saved." : "Removed.");
      if (method === "DELETE") { setClientId(""); setExtra(""); }
      router.refresh();
    } catch (err) { setError(err.message || "Network error."); }
    finally { setBusy(false); }
  }

  return <section className="card" aria-labelledby={`h-${id}`}>
    <div className="card-head"><h2 id={`h-${id}`}>{label}</h2><span className={"pill" + (ready ? "" : " off")}>{ready ? "Ready to connect" : "Needs setup"}</span></div>
    <div className="card-body">
      {ready ? <div className="actions start">{id === "google"
        ? <a className="btn btn-primary" href="/new">Connect Google</a>
        : <a className="btn btn-primary" href={`/api/oauth/${id}/start`}>Connect {label}</a>}</div> : null}
      <details className="more" open={!ready}>
        <summary>{info.needsClient ? `${label} app settings` : "How it works"}</summary>
        <ol>{info.steps.map((step) => <li key={step}>{step}</li>)}</ol>
        {info.register ? <p><a className="link" href={info.register} target="_blank" rel="noreferrer">Open the {label} page (new tab)</a></p> : null}
        <p className="muted small">Callback address for this site:</p>
        <div className="copyline"><code>{callback}</code><CopyButton value={callback} label="Copy address" /></div>
        {info.needsClient ? <form onSubmit={(e) => { e.preventDefault(); send("PUT", { client_id: clientId, client_secret: secret, extra }); }}>
          <div className="field"><label htmlFor={`${id}-client`}>Client ID</label><input id={`${id}-client`} value={clientId} onChange={(e) => setClientId(e.target.value)} required autoComplete="off" spellCheck={false} /></div>
          <div className="field"><label htmlFor={`${id}-secret`}>Client secret {saved ? <span>Saved. Leave empty to keep it.</span> : null}</label><input id={`${id}-secret`} type="password" value={secret} onChange={(e) => setSecret(e.target.value)} required={!saved} autoComplete="off" /></div>
          {info.extra ? <div className="field"><label htmlFor={`${id}-extra`}>{info.extra.label}</label><input id={`${id}-extra`} value={extra} onChange={(e) => setExtra(e.target.value)} required autoComplete="off" spellCheck={false} /><p>{info.extra.hint}</p></div> : null}
          <div className="actions"><span className="muted" role="status">{status}</span>
            {saved ? <button type="button" className="btn btn-danger" disabled={busy} onClick={() => { if (confirm(`Remove your ${label} app details? Connected ${label} accounts stop renewing until you add them again.`)) send("DELETE"); }}>Remove</button> : null}
            <button className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : `Save ${label} settings`}</button></div>
          {error ? <p className="error-text" role="alert">{error}</p> : null}
        </form> : null}
      </details>
    </div>
  </section>;
}

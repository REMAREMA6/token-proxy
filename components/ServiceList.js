"use client";
import Link from "next/link";
import { useState } from "react";
import { logoutNow } from "@/lib/client-auth";
import { downloadText } from "@/lib/download";

export default function ServiceList({ services }) {
  const [picked, setPicked] = useState([]);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const toggle = (id) => { setStatus(""); setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id])); };

  async function download(event) {
    event.preventDefault(); setBusy(true); setError(""); setStatus("");
    try {
      const response = await fetch("/api/skills/combined", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ids: picked, name }) });
      if (response.status === 401) { logoutNow(); return; }
      if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || "Could not make the file. Try again.");
      downloadText("token-proxy-services-SKILL.md", await response.text());
      setStatus("Downloaded one file for " + picked.length + (picked.length === 1 ? " service." : " services."));
    } catch (err) { setError(err.message || "Network error."); }
    finally { setBusy(false); }
  }

  return <>
    <div className="card">{services.map((service) => <div className="row service-row" key={service.id}>
      <label className="pick"><input type="checkbox" checked={picked.includes(service.id)} onChange={() => toggle(service.id)} /><span className="sr-only">Include {service.name} in one file</span></label>
      <Link className="who" href={`/services/${service.id}`}><span className="avatar" aria-hidden="true">{service.badge}</span><div><h2 className="row-title">{service.name}</h2><small className="muted">Uses {service.proxy_name}</small></div></Link>
      <div className="metric"><small>Type</small><strong>{service.typeLabel}</strong></div>
      <div className="metric"><small>Allowed hosts</small><strong>{service.hostCount}</strong></div>
      <div className="metric"><small>Proxy status</small><strong>{service.is_active ? "On" : "Paused"}</strong></div>
      <Link className="btn" href={`/services/${service.id}`} aria-label={`Manage ${service.name}`}>Manage</Link>
    </div>)}</div>

    <section className="card"><div className="card-head"><h2>One file for several services</h2></div><div className="card-body">
      <form onSubmit={download}>
        <p className="muted">Tick services above to put their instructions and keys in one SKILL.md.</p>
        <div className="field"><label htmlFor="combined-name">Who is this file for? <span>Optional</span></label><input id="combined-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="Claude, OpenCode, my laptop…" /></div>
        <div className="actions"><span className="muted" role="status">{status || (picked.length ? picked.length + " ticked" : "Nothing ticked yet")}</span><button className="btn btn-primary" disabled={busy || !picked.length}>{busy ? "Preparing…" : "Download one file"}</button></div>
        {error ? <p className="error-text" role="alert">{error}</p> : null}
      </form>
    </div></section>
  </>;
}

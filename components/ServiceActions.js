"use client";
import { useState } from "react";
import { logoutNow } from "@/lib/client-auth";

function download(filename, text) {
  const blob = new Blob([text], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url; anchor.download = filename;
  document.body.appendChild(anchor); anchor.click(); anchor.remove();
  URL.revokeObjectURL(url);
}

export default function ServiceActions({ service }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function generate() {
    setBusy(true); setError("");
    try {
      const response = await fetch(`/api/services/${service.id}/generate`, { method: "POST" });
      if (response.status === 401) { logoutNow(); return; }
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || "Could not generate access file.");
      }
      const text = await response.text();
      const filename = service.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "service";
      download(`${filename}-SKILL.md`, text);
    } catch (err) { setError(err.message || "Network error."); }
    finally { setBusy(false); }
  }
  async function remove() {
    if (!confirm("Delete this service? Its keys and allowed hosts will stop working. The connected proxy and token will remain.")) return;
    setBusy(true); setError("");
    try {
      const response = await fetch(`/api/services/${service.id}`, { method: "DELETE" });
      if (response.status === 401) { logoutNow(); return; }
      if (!response.ok) throw new Error("Could not delete service.");
      window.location.href = "/services";
    } catch (err) { setError(err.message || "Network error."); setBusy(false); }
  }
  return <div>
    <div className="note">Generate downloads a new SKILL.md and immediately revokes the previous key for this service. The file is not saved on the server. Keep the downloaded file safe.</div>
    <div className="actions"><button type="button" className="btn btn-primary" onClick={generate} disabled={busy}>{busy ? "Generating…" : "Generate SKILL.md"}</button><button type="button" className="btn btn-danger" onClick={remove} disabled={busy}>Delete service</button></div>
    {error ? <p className="error-text" role="alert">{error}</p> : null}
  </div>;
}

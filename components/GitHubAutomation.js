"use client";

import { useState } from "react";
import Link from "next/link";
import { logoutNow } from "@/lib/client-auth";

export default function GitHubAutomation({ proxies = [] }) {
  const [proxyId, setProxyId] = useState(proxies[0]?.id || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);

  async function generate(e) {
    e.preventDefault();
    if (!proxyId) return;
    const proxy = proxies.find((p) => p.id === proxyId);
    const ok = window.confirm(
      `Generate the GitHub automation SKILL.md for "${proxy?.name || "this proxy"}"?\n\n` +
        "This replaces the key inside your previous GitHub automation SKILL.md — that file stops working.\n" +
        "Your normal proxy SKILL.md is not affected."
    );
    if (!ok) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/services/github/skill", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ proxy_id: proxyId }),
      });
      const data = await response.json().catch(() => ({}));
      if (response.status === 401) {
        logoutNow();
        return;
      }
      if (!response.ok) throw new Error(data.error || "Could not generate the GitHub skill.");
      setResult(data);
    } catch (err) {
      setError(err.message || "Network error.");
    } finally {
      setBusy(false);
    }
  }

  if (result) {
    return (
      <section className="card">
        <div className="card-body" style={{ paddingTop: 26 }}>
          <div className="note">This replaced the key from your previous GitHub automation SKILL.md — that file no longer works. Your normal proxy SKILL.md is unaffected. The new key is shown only once; keep the downloaded file private.</div>
          <h2 style={{ fontSize: 20, marginBottom: 8 }}>Skill ready for {result.proxy_name}</h2>
          <p className="muted">Give this file to your AI agent. It explains how to use GitHub through the existing proxy_request MCP tool.</p>
          <div className="actions">
            <button type="button" className="btn" onClick={() => setResult(null)}>Back</button>
            <button type="button" className="btn btn-primary" onClick={() => {
              const blob = new Blob([result.skill], { type: "text/markdown" });
              const url = URL.createObjectURL(blob);
              const a = document.createElement("a");
              a.href = url;
              a.download = "github-automation-SKILL.md";
              document.body.appendChild(a);
              a.click();
              a.remove();
              URL.revokeObjectURL(url);
            }}>Download SKILL.md</button>
          </div>
        </div>
      </section>
    );
  }

  if (!proxies.length) {
    return (
      <section className="card empty">
        <h3>No GitHub proxy yet</h3>
        <p>Create a proxy with the upstream host set to api.github.com. Then return here to generate the GitHub automation skill.</p>
        <Link className="btn btn-primary" href="/new">Create GitHub proxy</Link>
      </section>
    );
  }

  return (
    <form className="card" onSubmit={generate}>
      <div className="card-head"><h2>Select a GitHub proxy</h2></div>
      <div className="card-body">
        <div className="field">
          <label htmlFor="github-proxy">GitHub connection <span>{proxies.length} available</span></label>
          <select id="github-proxy" value={proxyId} onChange={(e) => setProxyId(e.target.value)} required>
            {proxies.map((proxy) => (
              <option key={proxy.id} value={proxy.id}>{proxy.name} · {proxy.is_active ? "On" : "Paused"}</option>
            ))}
          </select>
          <p>Only proxies connected to api.github.com are listed. The selected proxy&apos;s stored token determines what the agent can do.</p>
        </div>
        {error ? <p className="error-text" role="alert">{error}</p> : null}
        <div className="actions">
          <span className="muted" role="status">{busy ? "Generating your skill…" : "Replaces the previous GitHub automation key. Your normal SKILL.md is unaffected."}</span>
          <button className="btn btn-primary" disabled={busy || !proxyId}>{busy ? "Generating…" : "Generate SKILL.md"}</button>
        </div>
      </div>
    </form>
  );
}

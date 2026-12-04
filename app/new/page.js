"use client";

import { useState } from "react";
import Link from "next/link";
import { logoutNow } from "@/lib/client-auth";

const STEPS = [
  "Encrypting token…",
  "Creating proxy…",
  "Generating key…",
  "Writing SKILL.md…",
];

function download(filename, text) {
  const blob = new Blob([text], { type: "text/markdown" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export default function NewTokenPage() {
  const [name, setName] = useState("");
  const [value, setValue] = useState("");
  const [host, setHost] = useState("");
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(0);
  const [err, setErr] = useState("");
  const [result, setResult] = useState(null);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    setStep(0);
    const timer = setInterval(() => setStep((s) => Math.min(s + 1, STEPS.length - 1)), 700);
    try {
      const r = await fetch("/api/proxies", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name, value, host }),
      });
      const j = await r.json().catch(() => ({}));
      clearInterval(timer);
      if (r.status === 401) {
        logoutNow();
        return;
      }
      if (!r.ok) {
        setErr(j.error || "Could not create proxy");
        setBusy(false);
        return;
      }
      setStep(STEPS.length);
      setResult(j);
    } catch {
      clearInterval(timer);
      setErr("Network error");
      setBusy(false);
    }
  }

  if (result) {
    const filename = `${(name || "proxy").replace(/[^a-z0-9]+/gi, "-")}-SKILL.md`;
    return (
      <div className="wrap">
        <div className="brand" style={{ marginBottom: 24 }}>token proxy</div>
        <h1>Proxy created</h1>
        <p className="muted">This is the only time the proxy key is shown.</p>

        <div className="card stack" style={{ marginTop: 18 }}>
          <div>
            <div className="small muted" style={{ marginBottom: 6 }}>Proxy key</div>
            <div className="keybox">
              <code>{result.key}</code>
            </div>
          </div>
          <div className="warn">
            This file contains a credential. Download it now — it will not be shown again.
            Don&apos;t post it publicly.
          </div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button className="primary" onClick={() => download(filename, result.skill)}>
              Download SKILL.md
            </button>
            <Link href={`/proxies/${result.id}`}>
              <button>Open proxy</button>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="wrap">
      <div className="brand" style={{ marginBottom: 24 }}>token proxy</div>
      <h1>Add token</h1>
      <p className="muted small">The token is encrypted and stored on the server. It is never shown again.</p>

      <form className="card" style={{ marginTop: 18 }} onSubmit={submit}>
        <label htmlFor="name">Name</label>
        <input
          id="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="GitHub for Claude"
          required
        />
        <label htmlFor="value">Token value</label>
        <input
          id="value"
          type="password"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="the real API token"
          required
        />
        <label htmlFor="host">Host</label>
        <input
          id="host"
          value={host}
          onChange={(e) => setHost(e.target.value)}
          placeholder="api.github.com"
          required
        />
        <p className="muted small" style={{ marginTop: 8 }}>
          The proxy is locked to this host. Nothing an agent sends can change it.
        </p>
        {err ? <div className="err">{err}</div> : null}
        <div style={{ marginTop: 18 }}>
          <button className="primary" disabled={busy}>
            {busy ? "Saving…" : "Create proxy"}
          </button>
        </div>
        {busy ? (
          <ul className="steps">
            {STEPS.map((s, i) => (
              <li key={s} className={i < step ? "done" : i === step ? "active" : ""}>
                {i < step ? "✓ " : ""}{s}
              </li>
            ))}
          </ul>
        ) : null}
      </form>
    </div>
  );
}

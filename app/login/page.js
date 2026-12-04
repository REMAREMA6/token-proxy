"use client";

import { useState } from "react";

export default function LoginPage() {
  const [mode, setMode] = useState("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      const r = await fetch(`/api/${mode}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        setErr(j.error || "Something went wrong");
        setBusy(false);
        return;
      }
      window.location.href = "/";
    } catch {
      setErr("Network error");
      setBusy(false);
    }
  }

  return (
    <div className="center">
      <div className="auth">
        <div className="brand" style={{ marginBottom: 20 }}>token proxy</div>
        <div className="card">
          <div className="tabs">
            <button
              type="button"
              className={mode === "login" ? "active" : ""}
              onClick={() => { setMode("login"); setErr(""); }}
            >
              Log in
            </button>
            <button
              type="button"
              className={mode === "signup" ? "active" : ""}
              onClick={() => { setMode("signup"); setErr(""); }}
            >
              Sign up
            </button>
          </div>
          <form onSubmit={submit}>
            <label htmlFor="email">Email</label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            <label htmlFor="password">Password</label>
            <input
              id="password"
              type="password"
              autoComplete={mode === "signup" ? "new-password" : "current-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={8}
              required
            />
            {err ? <div className="err">{err}</div> : null}
            <div style={{ marginTop: 18 }}>
              <button className="primary" disabled={busy} style={{ width: "100%" }}>
                {busy ? "Working…" : mode === "login" ? "Log in" : "Create account"}
              </button>
            </div>
          </form>
        </div>
        <p className="muted small" style={{ marginTop: 14 }}>
          Your real tokens stay on the server. Agents only get a proxy key.
        </p>
      </div>
    </div>
  );
}

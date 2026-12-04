"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { logoutNow } from "@/lib/client-auth";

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

export default function ProxyControls({ id, name, active }) {
  const router = useRouter();
  const [isActive, setIsActive] = useState(active);
  const [busy, setBusy] = useState(false);
  const [newKey, setNewKey] = useState(null);
  const [skill, setSkill] = useState(null);

  async function toggle() {
    setBusy(true);
    const next = !isActive;
    const r = await fetch(`/api/proxies/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ is_active: next }),
    });
    if (r.status === 401) {
      logoutNow();
      return;
    }
    if (r.ok) setIsActive(next);
    setBusy(false);
    router.refresh();
  }

  async function regenerate() {
    if (!confirm("Regenerate the proxy key? The old key stops working immediately.")) return;
    setBusy(true);
    const r = await fetch(`/api/proxies/${id}/regenerate`, { method: "POST" });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (r.status === 401) {
      logoutNow();
      return;
    }
    if (r.ok) {
      setNewKey(j.key);
      setSkill(j.skill);
      router.refresh();
    }
  }

  async function remove() {
    if (!confirm("Delete this proxy and its stored token permanently?")) return;
    setBusy(true);
    const r = await fetch(`/api/proxies/${id}`, { method: "DELETE" });
    if (r.status === 401) {
      logoutNow();
      return;
    }
    if (r.ok) {
      window.location.href = "/";
      return;
    }
    setBusy(false);
  }

  return (
    <div className="card stack">
      <div className="row" style={{ margin: 0, border: "none", padding: 0, background: "transparent" }}>
        <div>
          <div className="small muted">Status</div>
          <div>
            <span className={`dot ${isActive ? "on" : "off"}`} />{" "}
            {isActive ? "on" : "off"}
          </div>
        </div>
        <button onClick={toggle} disabled={busy}>
          {isActive ? "Switch off" : "Switch on"}
        </button>
      </div>

      {newKey ? (
        <div className="stack">
          <div className="warn">New key — shown once. Download the new SKILL.md now.</div>
          <div className="keybox">
            <code>{newKey}</code>
          </div>
          <button
            className="primary"
            onClick={() =>
              download(
                `${(name || "proxy").replace(/[^a-z0-9]+/gi, "-")}-SKILL.md`,
                skill || ""
              )
            }
          >
            Download SKILL.md
          </button>
        </div>
      ) : (
        <div>
          <div className="small muted" style={{ marginBottom: 6 }}>
            Lost the key or need a new one?
          </div>
          <button onClick={regenerate} disabled={busy}>
            Regenerate key &amp; SKILL.md
          </button>
        </div>
      )}

      <div>
        <button className="danger" onClick={remove} disabled={busy}>
          Delete proxy
        </button>
      </div>
    </div>
  );
}

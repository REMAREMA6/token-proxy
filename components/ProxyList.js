"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

export default function ProxyList({ initial }) {
  const [rows, setRows] = useState(initial);
  const router = useRouter();

  async function toggle(id, next) {
    setRows((r) => r.map((x) => (x.id === id ? { ...x, is_active: next } : x)));
    await fetch(`/api/proxies/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ is_active: next }),
    });
    router.refresh();
  }

  if (!rows.length) {
    return (
      <div className="card">
        <p className="muted" style={{ margin: 0 }}>
          No proxies yet. Add a token to create one.
        </p>
      </div>
    );
  }

  return (
    <div>
      {rows.map((p) => (
        <div className="row" key={p.id}>
          <div>
            <div className="name">
              <Link href={`/proxies/${p.id}`}>{p.name}</Link>
            </div>
            <div className="host">{p.host}</div>
          </div>
          <div className="switch">
            <span className={`dot ${p.is_active ? "on" : "off"}`} />
            <span className="small muted">{p.is_active ? "on" : "off"}</span>
            <button onClick={() => toggle(p.id, !p.is_active)}>
              {p.is_active ? "Switch off" : "Switch on"}
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

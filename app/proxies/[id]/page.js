import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { currentUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import ProxyControls from "@/components/ProxyControls";

export const dynamic = "force-dynamic";

export default async function ProxyDetail({ params }) {
  const uid = await currentUser();
  if (!uid) redirect("/api/logout?next=/login");
  const { id } = await params;

  const [proxy] = await sql`
    SELECT id, name, host, is_active, created_at
    FROM proxies WHERE id = ${id} AND user_id = ${uid}
  `;
  if (!proxy) notFound();

  const keys = await sql`
    SELECT key_prefix, revoked_at, last_used_at, created_at
    FROM proxy_keys WHERE proxy_id = ${id}
    ORDER BY created_at DESC LIMIT 5
  `;

  const logs = await sql`
    SELECT method, path, status, created_at
    FROM request_logs WHERE proxy_id = ${id}
    ORDER BY created_at DESC LIMIT 50
  `;

  const base = `/p/${proxy.id}`;

  return (
    <div className="wrap">
      <div className="top">
        <div className="brand">token proxy</div>
        <Link href="/" className="small">← All proxies</Link>
      </div>

      <h1>{proxy.name}</h1>
      <p className="muted" style={{ marginTop: 0 }}>
        Locked to <code>{proxy.host}</code>
      </p>

      <h2>Proxy URL</h2>
      <div className="keybox">
        <code>{base}</code>
      </div>
      <p className="muted small">
        Replace <code>https://{proxy.host}</code> with this base in your API calls.
        The host is fixed — an agent cannot point it elsewhere.
      </p>

      <h2>Controls</h2>
      <ProxyControls id={proxy.id} name={proxy.name} active={proxy.is_active} />

      <h2>Keys</h2>
      <div className="card">
        <table>
          <thead>
            <tr><th>Prefix</th><th>Created</th><th>Last used</th><th>State</th></tr>
          </thead>
          <tbody>
            {keys.map((k, i) => (
              <tr key={i}>
                <td><code>{k.key_prefix}…</code></td>
                <td>{new Date(k.created_at).toLocaleString()}</td>
                <td>{k.last_used_at ? new Date(k.last_used_at).toLocaleString() : "—"}</td>
                <td>{k.revoked_at ? <span className="badge">revoked</span> : <span className="badge">active</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2>Recent requests</h2>
      <div className="card">
        {logs.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>No requests yet.</p>
        ) : (
          <table>
            <thead>
              <tr><th>When</th><th>Method</th><th>Path</th><th>Status</th></tr>
            </thead>
            <tbody>
              {logs.map((l, i) => (
                <tr key={i}>
                  <td>{new Date(l.created_at).toLocaleString()}</td>
                  <td>{l.method}</td>
                  <td><code>{l.path}</code></td>
                  <td>{l.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

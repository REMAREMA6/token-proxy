import { redirect } from "next/navigation";
import Link from "next/link";
import { currentUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import ProxyList from "@/components/ProxyList";
import LogoutButton from "@/components/LogoutButton";

export const dynamic = "force-dynamic";

export default async function Home() {
  const uid = await currentUser();
  if (!uid) redirect("/api/logout?next=/login");

  const rows = await sql`
    SELECT id, name, host, is_active, created_at
    FROM proxies WHERE user_id = ${uid}
    ORDER BY created_at DESC
  `;

  return (
    <div className="wrap">
      <div className="top">
        <div className="brand">token proxy</div>
        <div className="switch">
          <LogoutButton />
        </div>
      </div>

      <div className="top" style={{ marginBottom: 16 }}>
        <div>
          <h1>Your proxies</h1>
          <p className="muted small" style={{ margin: 0 }}>
            One token, one proxy. The real token never leaves the server.
          </p>
        </div>
        <Link href="/new">
          <button className="primary">Add token</button>
        </Link>
      </div>

      <ProxyList initial={rows} />
    </div>
  );
}

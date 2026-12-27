import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import AppShell from "@/components/AppShell";
import LogTable from "@/components/LogTable";

export const dynamic = "force-dynamic";

export const metadata = { title: "Activity – Token Proxy" };
export default async function Activity() {
 const uid=await currentUser();
 if(!uid) redirect("/api/logout?next=/login");
 const logs=await sql`SELECT l.proxy_id,p.name,l.method,l.path,l.status,l.created_at FROM request_logs l JOIN proxies p ON p.id=l.proxy_id WHERE p.user_id=${uid} ORDER BY l.created_at DESC LIMIT 100`;
 return <AppShell><div className="page">
  <div className="hero"><h1>Activity</h1><p>The latest 100 requests across your proxies. Only method, path and status are recorded.</p></div>
  <div className="card">{logs.length?<div className="card-body"><LogTable logs={logs} showProxy/></div>:<div className="empty"><h2>No requests yet</h2><p>Requests show up here once an agent calls one of your proxies.</p></div>}</div>
 </div></AppShell>;
}

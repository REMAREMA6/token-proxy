import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { ago } from "@/lib/format";
import ProxyList from "@/components/ProxyList";
import AppShell from "@/components/AppShell";
import Flow from "@/components/Flow";

export const dynamic = "force-dynamic";

export default async function Home() {
 const uid=await currentUser();
 if(!uid) redirect("/api/logout?next=/login");
 const proxies=await sql`SELECT id,name,host,is_active,created_at FROM proxies WHERE user_id=${uid} ORDER BY created_at DESC`;
 // age 0 is the last 24 hours, age 6 the oldest day shown.
 const daily=await sql`SELECT l.proxy_id, floor(extract(epoch from (now()-l.created_at))/86400)::int AS age, count(*)::int AS n FROM request_logs l JOIN proxies p ON p.id=l.proxy_id WHERE p.user_id=${uid} AND l.created_at > now() - interval '7 days' GROUP BY 1,2`;
 const latest=await sql`SELECT l.proxy_id, max(l.created_at) AS last_request FROM request_logs l JOIN proxies p ON p.id=l.proxy_id WHERE p.user_id=${uid} GROUP BY 1`;
 const rows=proxies.map(p=>{
  const days=Array(7).fill(0);
  for(const d of daily) if(d.proxy_id===p.id&&d.age>=0&&d.age<7) days[6-d.age]=d.n;
  return {id:p.id,name:p.name,host:p.host,is_active:p.is_active,days,last:ago(latest.find(x=>x.proxy_id===p.id)?.last_request)};
 });
 const on=rows.filter(x=>x.is_active).length;
 return <AppShell><div className="page">
  <div className="hero"><h1>Your agents get access.<br/>Your token <em>stays here.</em></h1><p>{rows.length} {rows.length===1?"proxy":"proxies"} · {on} switched on</p></div>
  <Flow/>
  <ProxyList initial={rows}/>
 </div></AppShell>;
}

import { redirect } from "next/navigation";
import Link from "next/link";
import { currentUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import AppShell from "@/components/AppShell";
import ServiceForm from "@/components/ServiceForm";

export const dynamic = "force-dynamic";
export default async function NewServicePage() {
  const uid = await currentUser();
  if (!uid) redirect("/api/logout?next=/login");
  const proxies = await sql`SELECT id, name, is_active FROM proxies WHERE user_id=${uid} ORDER BY created_at DESC`;
  return <AppShell><div className="page narrow"><Link className="back" href="/services">← All services</Link><div className="hero"><h1>Create a <em>direct service.</em></h1><p>Choose a saved token, then decide which API hosts an agent may access.</p></div><ServiceForm proxies={proxies}/></div></AppShell>;
}

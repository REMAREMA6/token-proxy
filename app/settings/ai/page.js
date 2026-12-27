import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import AppShell from "@/components/AppShell";
import AIProviderSettings from "@/components/AIProviderSettings";
export const dynamic="force-dynamic";
export const metadata = { title: "AI provider – Token Proxy" };
export default async function AISettings() {
  if(!(await currentUser())) redirect("/api/logout?next=/login");
  return <AppShell><div className="page"><div className="hero"><h1>AI <em>provider</em></h1><p>Connect your own AI account. Your key is encrypted and never shown again.</p></div><AIProviderSettings/></div></AppShell>;
}

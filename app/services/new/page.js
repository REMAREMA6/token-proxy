import {redirect} from "next/navigation";
import Link from "next/link";
import {currentUser} from "@/lib/auth";
import {sql} from "@/lib/db";
import AppShell from "@/components/AppShell";
import ServiceForm from "@/components/ServiceForm";
export const dynamic="force-dynamic";
export default async function NewServicePage({searchParams}){
 const uid=await currentUser();if(!uid)redirect("/api/logout?next=/login");
 const params=await searchParams||{},template=params.type==="github"?"github":"custom",type=params.type==="automation"||template==="github"?"automation":"direct";
 const proxies=await sql`SELECT id,name,is_active FROM proxies WHERE user_id=${uid} ORDER BY created_at DESC`;
 const title=template==="github"?"GitHub automation":type==="automation"?"custom automation":"direct service";
 return <AppShell><div className="page narrow"><Link className="back" href="/services">← All services</Link><div className="hero"><h1>Create a <em>{title}.</em></h1><p>{template==="github"?"Choose the saved GitHub token. The built-in GitHub instructions and api.github.com host are fixed.":"Choose a saved token, then decide which API hosts an agent may access."}</p></div><ServiceForm proxies={proxies} type={type} template={template}/></div></AppShell>;
}

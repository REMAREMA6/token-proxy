import {redirect} from "next/navigation";
import Link from "next/link";
import {currentUser} from "@/lib/auth";
import {sql} from "@/lib/db";
import AppShell from "@/components/AppShell";
import ServiceForm from "@/components/ServiceForm";
import { AUTOMATION_TEMPLATE_VALUES, automationTemplateTypeLabel, getBuiltInAutomationTemplate } from "@/lib/automation-templates";
export const dynamic="force-dynamic";
export const metadata = { title: "New service – Token Proxy" };
export default async function NewServicePage({searchParams}){
 const uid=await currentUser();if(!uid)redirect("/api/logout?next=/login");
 const params=await searchParams||{};
 const template=AUTOMATION_TEMPLATE_VALUES.includes(params.type)?params.type:"custom";
 const type=template!=="custom"||params.type==="automation"?"automation":"direct";
 const proxies=await sql`SELECT id,name,is_active FROM proxies WHERE user_id=${uid} ORDER BY created_at DESC`;
 const builtIn=getBuiltInAutomationTemplate(template);
 const title=automationTemplateTypeLabel(template,type,{automation:"custom automation",direct:"direct service"});
 const description=builtIn?builtIn.description:"Choose a saved token, then decide which API hosts an agent may access.";
 return <AppShell><div className="page narrow"><Link className="back" href="/services">← All services</Link><div className="hero"><h1>Create a <em>{title}.</em></h1><p>{description}</p></div><ServiceForm proxies={proxies} type={type} template={template}/></div></AppShell>;
}

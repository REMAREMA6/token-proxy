import {redirect} from "next/navigation";
import Link from "next/link";
import {currentUser} from "@/lib/auth";
import {sql} from "@/lib/db";
import AppShell from "@/components/AppShell";
import ServiceForm from "@/components/ServiceForm";
export const dynamic="force-dynamic";
export default async function NewServicePage({searchParams}){
 const uid=await currentUser();if(!uid)redirect("/api/logout?next=/login");
 const params=await searchParams||{};
 const template=["github","sanity","cloudflare","oracle","ssh"].includes(params.type)?params.type:"custom";
 const type=template!=="custom"||params.type==="automation"?"automation":"direct";
 const proxies=await sql`SELECT id,name,is_active FROM proxies WHERE user_id=${uid} ORDER BY created_at DESC`;
 const title=template==="github"?"GitHub automation":template==="sanity"?"Sanity automation":template==="cloudflare"?"Cloudflare automation":template==="oracle"?"Oracle automation":template==="ssh"?"SSH automation":type==="automation"?"custom automation":"direct service";
 const description=template==="github"?"Connect a saved GitHub token. The built-in instructions and api.github.com host are fixed.":template==="sanity"?"Connect a saved account-level Sanity API token. The agent can work across every project the token is permitted to access.":template==="cloudflare"?"Connect a saved Cloudflare API token. The built-in service is fixed to api.cloudflare.com.":template==="oracle"?"Connect a saved Oracle Cloud key. Save it first under Add token → Oracle Cloud key: upload the private key file and paste the configuration file preview.":template==="ssh"?"Connect a saved SSH key. Save it first under Add token → SSH key file. Then enter the one host the agent may reach with ssh.":"Choose a saved token, then decide which API hosts an agent may access.";
 return <AppShell><div className="page narrow"><Link className="back" href="/services">← All services</Link><div className="hero"><h1>Create a <em>{title}.</em></h1><p>{description}</p></div><ServiceForm proxies={proxies} type={type} template={template}/></div></AppShell>;
}

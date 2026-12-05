import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import AppShell from "@/components/AppShell";
import Flow from "@/components/Flow";

export const dynamic = "force-dynamic";

const steps=[
 ["Add your token","Name it and give the API host. The token is encrypted on the server before it is stored."],
 ["Give your agent the SKILL.md","It holds the proxy address and a proxy key. The key is shown once; your real token is not in the file."],
 ["The proxy does the swap","It checks the proxy key, attaches your real token and sends the request to that one host."],
 ["Stay in control","Pause a proxy, replace its key or delete it at any time. Anyone with the proxy key can do what your token allows on that host, so give the token only the permissions it needs."],
];

export default async function How() {
 if(!(await currentUser())) redirect("/api/logout?next=/login");
 return <AppShell><div className="page">
  <div className="hero"><h1>How it <em>works</em></h1></div>
  <Flow/>
  <ol className="card steps">{steps.map(([title,text])=><li key={title}><div><h2>{title}</h2><p>{text}</p></div></li>)}</ol>
 </div></AppShell>;
}

import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import AppShell from "@/components/AppShell";
import Flow from "@/components/Flow";

export const dynamic = "force-dynamic";

const sections = [
 ["1. Add a token", "Give the token a name and its value. The server encrypts the value and stores it behind a proxy. You do not enter a host here. You can add several tokens, and switch each proxy on or off."],
 ["2. Create a service", "A service is separate from a proxy. Choose the proxy it will use, give the service a name, and add the allowed host or hosts it may reach. You can edit the allowed hosts later. One proxy can be shared by several services; each service keeps its own host list."],
 ["3. Generate the SKILL.md", "When you press Generate, the app creates a fresh key for that service and downloads its SKILL.md. The file is not saved by the app. Generate again whenever you need a new copy: the new key immediately replaces that service's previous key. Other services using the same proxy are not affected."],
];

export const metadata = { title: "How it works – Token Proxy" };
export default async function How() {
 if(!(await currentUser())) redirect("/api/logout?next=/login");
 return <AppShell><div className="page">
  <div className="hero"><h1>How it <em>works</em></h1><p>Your token stays behind the proxy. A service decides which hosts an agent can reach.</p></div>
  <Flow/>
  <ol className="card steps">{sections.map(([title,text])=><li key={title}><div><h2>{title}</h2><p>{text}</p></div></li>)}</ol>
  <section className="card how-card">
   <div className="card-head"><h2>The three parts of SKILL.md</h2></div>
   <div className="card-body">
    <div className="how-part"><strong>1. Access instructions</strong><p>Written by the app. They explain how the agent reaches the proxy through this service. This part cannot be edited.</p></div>
    <div className="how-part"><strong>2. Your instructions</strong><p>Optional text you write to tell the agent how to use the token. The app saves this text so you do not need to type it again when generating a new file.</p></div>
    <div className="how-part"><strong>3. Extra information</strong><p>Optional additional details, such as addresses or other information the agent needs. This text is also saved for the next generation.</p></div>
   </div>
  </section>
  <section className="card how-card">
   <div className="card-head"><h2>Allowed hosts and keys</h2></div>
   <div className="card-body">
    <p>Allowed hosts belong to the service, not the proxy. The agent cannot change the destination by changing a path, header or redirect. If two services share one proxy, each service can still reach only its own allowed hosts.</p>
    <p>A service key belongs to that service. Generating a new SKILL.md revokes the previous key for that service only. The real token is never placed in the downloaded file; only a hash of the service key is stored.</p>
    <p>Switching a proxy off pauses access through every service that uses it. Deleting a service does not delete its proxy or the token behind it.</p>
   </div>
  </section>
  <section className="card how-card">
   <div className="card-head"><h2>Direct and automation services</h2></div>
   <div className="card-body">
    <p>A direct service gives an agent access to the API hosts you list. An automation service works the same way, with extra task instructions. Built-in provider automations are fixed templates: GitHub, Sanity, Cloudflare, Oracle and SSH keep their provider-specific access, while Gemini, Groq, Kilo Code and NVIDIA are API-only services with fixed hosts. Their instructions and hosts are not editable. You can also create your own automation service.</p>
   </div>
  </section>
  <section className="card how-card">
   <div className="card-head"><h2>Workspace helper</h2></div>
   <div className="card-body">
    <p>Use the helper icon in the corner to open a chat panel. It can suggest names and the next step using workspace names, allowed hosts, switch status and recent activity. It cannot create, edit or delete anything, and it never receives your real tokens or keys.</p>
   </div>
  </section>
 </div></AppShell>;
}

import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import AppShell from "@/components/AppShell";

export const dynamic = "force-dynamic";

// One entry per automation service. Adding a service is one more entry here.
const SERVICES = [
  {
    id: "github",
    name: "GitHub automation",
    href: "/github",
    summary: "Let an agent work with your repos, files, branches, issues, pull requests, Actions and Codespaces.",
  },
];

export default async function AutomationsPage() {
  const uid = await currentUser();
  if (!uid) redirect("/api/logout?next=/login");

  return (
    <AppShell>
      <div className="page">
        <div className="hero">
          <h1>Automation <em>services.</em></h1>
          <p>Pick a service, choose the proxy it should use, and get a SKILL.md that lists what your agent can do.</p>
        </div>
        <div className="card">
          {SERVICES.map((service) => (
            <div className="row" key={service.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16 }}>
              <Link className="who" href={service.href}>
                <span className="avatar" aria-hidden="true">{service.name.slice(0, 1)}</span>
                <div>
                  <h3>{service.name}</h3>
                  <p className="muted">{service.summary}</p>
                </div>
              </Link>
              <Link className="go" href={service.href} aria-label={`Open ${service.name}`}>→</Link>
            </div>
          ))}
        </div>
      </div>
    </AppShell>
  );
}

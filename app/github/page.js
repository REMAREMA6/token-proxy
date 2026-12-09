import { redirect } from "next/navigation";
import Link from "next/link";
import { currentUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import AppShell from "@/components/AppShell";
import GitHubAutomation from "@/components/GitHubAutomation";

export const dynamic = "force-dynamic";

export default async function GitHubAutomationPage() {
  const uid = await currentUser();
  if (!uid) redirect("/api/logout?next=/login");

  const proxies = await sql`
    SELECT id, name, host, is_active
    FROM proxies
    WHERE user_id = ${uid} AND host = 'api.github.com'
    ORDER BY created_at DESC
  `;

  return (
    <AppShell>
      <div className="page narrow">
        <Link className="back" href="/automations">← All automations</Link>
        <div className="hero">
          <h1>GitHub <em>automation.</em></h1>
          <p>Choose a GitHub proxy and generate the instructions your AI agent needs to work with repositories, pull requests, Actions, and Codespaces.</p>
        </div>
        <GitHubAutomation proxies={proxies} />
      </div>
    </AppShell>
  );
}

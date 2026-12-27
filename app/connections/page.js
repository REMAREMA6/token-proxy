import { redirect } from "next/navigation";
import { headers } from "next/headers";
import Link from "next/link";
import { currentUser } from "@/lib/auth";
import { loadClient } from "@/lib/oauth";
import { publicOrigin } from "@/lib/origin";
import { OAUTH_PROVIDERS } from "@/lib/oauth-providers";
import AppShell from "@/components/AppShell";
import ConnectionCard from "@/components/ConnectionCard";

export const metadata = { title: "Connections – Token Proxy" };
export const dynamic = "force-dynamic";

const GOOGLE = {
  label: "Google (includes Gemini)", needsClient: true, extra: null, register: "https://console.cloud.google.com/apis/credentials",
  steps: [
    "Open the link and create an OAuth client of type Web application.",
    "Authorised redirect URI: add the callback address shown below, once for each address you host this app on.",
    "Switch on the Google APIs you want to use, then paste the Client ID and secret here.",
  ],
};

export default async function ConnectionsPage({ searchParams }) {
  const uid = await currentUser();
  if (!uid) redirect("/api/logout?next=/login");
  const params = (await searchParams) || {};
  const origin = publicOrigin({ headers: await headers(), url: "http://localhost" });
  const list = [...Object.entries(OAUTH_PROVIDERS), ["google", GOOGLE]];
  const cards = await Promise.all(list.map(async ([id, info]) => {
    const client = info.needsClient ? await loadClient(uid, id) : null;
    const fallback = id === "google" && !client && process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET;
    // Only the client ID and extra field go to the browser, never the secret.
    return { id, info, saved: client ? { id: client.id, extra: client.extra } : fallback ? { id: process.env.GOOGLE_CLIENT_ID, extra: "" } : null,
      callback: (id === "google" && process.env.GOOGLE_REDIRECT_URI) || origin + "/auth/" + id + "/callback" };
  }));
  return <AppShell><div className="page narrow">
    <div className="hero"><h1>Connect <em>accounts.</em></h1><p>Sign in instead of pasting tokens. You set up each service once; the details are saved in your database, so every address of this app can use them.</p></div>
    <div role="status">
      {typeof params.connected === "string" ? <p className="note good">Connected: {params.connected}. <Link className="link" href={typeof params.proxy === "string" ? `/proxies/${encodeURIComponent(params.proxy)}` : "/"}>Open the proxy</Link></p> : null}
    </div>
    {typeof params.error === "string" ? <p className="note bad" role="alert">{params.error}</p> : null}
    {cards.map((c) => <ConnectionCard key={c.id} id={c.id} label={c.info.label} info={c.info} saved={c.saved} callback={c.callback} />)}
  </div></AppShell>;
}

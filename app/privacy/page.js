export const metadata = { title: "Privacy Policy – Token Proxy", description: "How Token Proxy handles your data." };

const wrap = { maxWidth: 720, margin: "0 auto", padding: "48px 20px", fontFamily: "system-ui, sans-serif", lineHeight: 1.6, color: "var(--ink)" };

export default function Privacy() {
 return <main style={wrap}>
  <h1>Privacy Policy</h1>
  <p>Last updated: 20 December 2026</p>
  <p>Token Proxy is a personal tool that stores API tokens and access permissions so that AI agents can use a service without seeing the real token.</p>
  <h2>What we store</h2>
  <ul>
   <li>Your account email and a hashed password.</li>
   <li>Tokens you add, and tokens issued when you connect an account (for example a Google access token and refresh token). These are stored encrypted.</li>
   <li>The names, allowed hosts and settings of the proxies and services you create.</li>
   <li>Activity logs of requests made through your services (host, path, time and result).</li>
  </ul>
  <h2>Google user data</h2>
  <p>If you connect a Google account, Token Proxy asks only for the permissions you tick on the approval screen. Google data is accessed only when a service you created makes a request on your behalf. We do not read your Google data for any other purpose, we do not sell it, we do not share it with anyone, and we do not use it for advertising or to train AI models. The use of information received from Google APIs follows the Google API Services User Data Policy, including the Limited Use requirements.</p>
  <h2>How we protect it</h2>
  <p>Tokens are encrypted on the server. The real token is never placed in a generated SKILL.md file and is never returned to an agent.</p>
  <h2>Sharing</h2>
  <p>We do not sell or share your data. Requests you send through a service are forwarded only to the hosts you allowed for that service.</p>
  <h2>Deleting your data</h2>
  <p>You can disconnect an account or delete a proxy or service at any time inside the app, which removes the stored token. You can also revoke access from your Google Account settings. To ask for everything to be deleted, email <a href="mailto:rema6rema6rema6@gmail.com" style={{color:"var(--orange-ink)",textDecoration:"underline"}}>rema6rema6rema6@gmail.com</a>.</p>
  <h2>Contact</h2>
  <p><a href="mailto:rema6rema6rema6@gmail.com" style={{color:"var(--orange-ink)",textDecoration:"underline"}}>rema6rema6rema6@gmail.com</a></p>
  <p><a href="/about" style={{color:"var(--orange-ink)",textDecoration:"underline"}}>Home</a> · <a href="/terms" style={{color:"var(--orange-ink)",textDecoration:"underline"}}>Terms of Service</a></p>
 </main>;
}

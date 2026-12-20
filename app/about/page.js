export const metadata = { title: "About Token Proxy", description: "A private tool that keeps API tokens behind a proxy so AI agents never see them." };

const wrap = { maxWidth: 720, margin: "0 auto", padding: "48px 20px", fontFamily: "system-ui, sans-serif", lineHeight: 1.6, color: "#e6e8ee" };

export default function About() {
 return <main style={wrap}>
  <h1>Token Proxy</h1>
  <p>Token Proxy is a small private tool for keeping API tokens safe. You store a token once. AI agents and automations then reach the service through the proxy, so the agent never sees the real token.</p>
  <h2>What it does</h2>
  <ul>
   <li>Stores each token encrypted on the server.</li>
   <li>Lets you create services that are locked to specific hosts.</li>
   <li>Lets you connect an account (for example a Google account) by pressing Connect and approving the permissions you choose.</li>
   <li>Generates a SKILL.md file that tells an agent how to use a service.</li>
  </ul>
  <h2>Who it is for</h2>
  <p>Token Proxy is a personal tool built and run by its owner for their own accounts and for friends and family they know personally. It is not a public product.</p>
  <p>Contact: <a href="mailto:rema6rema6rema6@gmail.com" style={{color:"#8ab4f8"}}>rema6rema6rema6@gmail.com</a></p>
  <p><a href="/privacy" style={{color:"#8ab4f8"}}>Privacy Policy</a> · <a href="/terms" style={{color:"#8ab4f8"}}>Terms of Service</a></p>
 </main>;
}

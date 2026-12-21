import re,pathlib
def sub(f,old,new,count=1):
    p=pathlib.Path(f); s=p.read_text(); assert old in s,(f,old[:60]); p.write_text(s.replace(old,new,count))
f="lib/automation-templates.js"
sub(f,'  google: Object.freeze({','''  instabox: Object.freeze({
    name: "InstaBox automation",
    label: "InstaBox",
    badge: "IB",
    host: "api.instabox.sh",
    skillName: "instabox-automation",
    description: "Connect a saved InstaBox API key. The built-in service is fixed to api.instabox.sh and sends the key as Authorization Bearer for API requests.",
  }),
  google: Object.freeze({''')
# Same fixed-host, key-only, API-only behaviour as the AI provider templates.
sub(f,'Object.freeze(["gemini", "groq", "kilo", "nvidia"])','Object.freeze(["gemini", "groq", "kilo", "nvidia", "instabox"])')
f="lib/service-skill.js"
p=pathlib.Path(f); s=p.read_text().rstrip("\n")
s+='''

export function buildInstaboxAutomationSkill({ service, baseUrl, key }) {
  return buildAiProviderAutomationSkill({
    service, baseUrl, key,
    skillName: "instabox-automation",
    title: "InstaBox automation",
    description: "Use the owner's InstaBox API key through the locked InstaBox automation service to create cloud machines, run commands on them and publish ports.",
    intro: "Use this service for InstaBox API requests (Linux cloud machines). The proxy keeps the saved InstaBox API key encrypted and adds it to upstream requests server-side. Never ask for the real InstaBox API key, print it, or place it in a request.",
    instructions: `## 2. InstaBox API instructions (fixed by the product)

The service is locked to \\`api.instabox.sh\\`. Token Proxy injects the key as \\`Authorization: Bearer <token>\\` and adds the \\`Idempotency-Key\\` header InstaBox requires, so you do not send either.

### Machines

- List: \\`GET /v1/machines\\`. Reuse an existing machine before creating one; the free plan allows one.
- Create: \\`POST /v1/machines\\` with \\`{"name":"box","templateId":"agent-browser"}\\`. It answers 202 with an operation. Poll \\`GET /v1/operations/{id}?wait=25s\\` until \\`state\\` is \\`succeeded\\` or \\`failed\\`.
- Pause and resume: \\`POST /v1/machines/{id}/suspend\\` and \\`POST /v1/machines/{id}/resume\\`.
- Delete: \\`DELETE /v1/machines/{id}\\` also needs the header \\`X-Confirm-Delete: <machine-id>\\`. Only direct HTTP can send it; over MCP, ask the owner to delete in the InstaBox dashboard. Delete only when the owner asks.

### Commands

\\`POST /v1/machines/{id}/exec\\` with \\`{"cmd":"uname -a","timeoutSeconds":60}\\` returns the output and exit code. Run long jobs in the background (\\`nohup ... > log 2>&1 &\\`) and read the log with later calls. A retried exec runs the command again.

### Public ports

\\`POST /v1/machines/{id}/ports\\` with \\`{"port":4096}\\` gives a web server an HTTPS URL (ports 1024 to 65535). Add \\`"access":"private"\\` for a private link; it is shown only once. Anything published publicly must be protected by a password.`,
    references: [
      "https://instabox.sh/docs/api-reference/introduction",
      "https://api.instabox.sh/v1/openapi.json",
    ],
  });
}
'''
p.write_text(s)
f="app/api/services/[id]/generate/route.js"
sub(f,"buildNvidiaAutomationSkill }","buildNvidiaAutomationSkill, buildInstaboxAutomationSkill }")
sub(f,'                    ? buildNvidiaAutomationSkill({service,baseUrl,key})\n','''                    ? buildNvidiaAutomationSkill({service,baseUrl,key})
                    : service.automation_template==="instabox"
                    ? buildInstaboxAutomationSkill({service,baseUrl,key})
''')
f="app/api/forward/[serviceId]/[host]/[[...rest]]/route.js"
sub(f,'  const contentType = req.headers.get("content-type");\n  if (BODY','''  // InstaBox rejects lifecycle calls without an Idempotency-Key, and MCP callers cannot set headers.
  if (service.automation_template === "instabox" && method !== "GET" && method !== "HEAD") {
    headers.set("idempotency-key", req.headers.get("idempotency-key") || crypto.randomUUID());
    const confirm = req.headers.get("x-confirm-delete");
    if (confirm) headers.set("x-confirm-delete", confirm);
  }
  const contentType = req.headers.get("content-type");
  if (BODY''')
sub("app/s/[serviceId]/[host]/[[...rest]]/route.js","This built-in AI provider automation","This built-in provider automation")
# migrations: every re-run file must list every template
for p in pathlib.Path("scripts").rglob("*.sql"):
    s=p.read_text()
    if "'nvidia', 'google'))" in s: p.write_text(s.replace("'nvidia', 'google'))","'nvidia', 'google', 'instabox'))"))
m=pathlib.Path("scripts/migrations/009_google_automation_template.sql").read_text()
m=m.replace("009_google_automation_template","010_instabox_automation_template")
m=re.sub(r"\A(--.*\n)+","-- Add the built-in InstaBox automation template.\n-- This file runs again on every start, so it must list every template that exists.\n",m)
pathlib.Path("scripts/migrations/010_instabox_automation_template.sql").write_text(m)
sub("scripts/schema.sql","('009_google_automation_template')","('009_google_automation_template'), ('010_instabox_automation_template')")
p=pathlib.Path("Dockerfile"); s=p.read_text()
line=[l for l in s.splitlines() if l.startswith("COPY") and "009_google" in l][0]
s=s.replace(line,line+"\n"+line.replace("009_google","010_instabox"))
s=s.replace("-f /app/scripts/migrations/009_google_automation_template.sql",'-f /app/scripts/migrations/009_google_automation_template.sql && psql \\"$DATABASE_URL\\" -v ON_ERROR_STOP=1 -f /app/scripts/migrations/010_instabox_automation_template.sql'); p.write_text(s)
sub("scripts/test-services-migration.mjs",'"009_google_automation_template"','"009_google_automation_template","010_instabox_automation_template"') if '"009_google_automation_template"' in pathlib.Path("scripts/test-services-migration.mjs").read_text() else print("NOTE no 009 in migration test")
f="scripts/test-ai-provider-automations.mjs"
sub(f,'skillPatterns: [/\\/v1\\/chat\\/completions/, /\\/v1\\/models/, /NVIDIA/, /Authorization: Bearer/],\n  },\n','''skillPatterns: [/\\/v1\\/chat\\/completions/, /\\/v1\\/models/, /NVIDIA/, /Authorization: Bearer/],
  },
  {
    template: "instabox",
    name: "InstaBox automation",
    host: "api.instabox.sh",
    skillName: "instabox-automation",
    authKind: "bearer",
    modelsPath: "/v1/machines",
    writePath: "/v1/machines/m_fixture/exec",
    writeBody: { cmd: "uname -a", timeoutSeconds: 60 },
    skillPatterns: [/\\/v1\\/machines\\/\\{id\\}\\/exec/, /\\/v1\\/machines/, /Idempotency-Key/, /Authorization: Bearer/],
  },
''')
sub(f,"IN ('gemini','groq','kilo','nvidia')","IN ('gemini','groq','kilo','nvidia','instabox')")
sub("tests/e2e/ui.spec.js",'"integrate.api.nvidia.com","Authorization: Bearer"],','"integrate.api.nvidia.com","Authorization: Bearer"],\n  ["instabox",/create a instabox automation/i,"api.instabox.sh","Authorization: Bearer"],')
sub("tests/e2e/ui.spec.js",'"NVIDIA automation"]','"NVIDIA automation","InstaBox automation"]')
sub("README.md","- **Built-in NVIDIA automation:**","- **Built-in InstaBox automation:** an API-only fixed service for `api.instabox.sh` that injects the saved key as `Authorization: Bearer` and adds the `Idempotency-Key` InstaBox requires.\n- **Built-in NVIDIA automation:**")
p=pathlib.Path("scripts/test-services-migration.mjs"); s=p.read_text()
p.write_text(s.replace('"nvidia","google"])','"nvidia","google","instabox"])'))

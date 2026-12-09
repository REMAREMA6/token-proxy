const apiKey = process.env.KILOGATE;
if (!apiKey) throw new Error("KILOGATE Actions secret is not configured");

const controller = new AbortController();
const timeout = setTimeout(() => controller.abort(), 25_000);
try {
  const response = await fetch("https://api.kilo.ai/api/gateway/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "meta/muse-ember-1.1:free",
      messages: [
        { role: "system", content: "Reply with exactly: KILO_PROVIDER_OK" },
        { role: "user", content: "Confirm the provider connection." },
      ],
      max_tokens: 24,
      stream: false,
    }),
    signal: controller.signal,
  });
  if (!response.ok) {
    // Do not print upstream response bodies; they may contain provider diagnostics.
    throw new Error(`Kilo provider returned HTTP ${response.status}`);
  }
  const result = await response.json();
  const answer = result?.choices?.[0]?.message?.content;
  if (typeof answer !== "string" || !answer.trim()) {
    throw new Error("Kilo provider returned no assistant text");
  }
  if (!answer.includes("KILO_PROVIDER_OK")) {
    throw new Error("Kilo provider responded, but did not satisfy the smoke-test prompt");
  }
  process.stdout.write("Kilo provider smoke test passed (meta/muse-ember-1.1:free).\\n");
} finally {
  clearTimeout(timeout);
}

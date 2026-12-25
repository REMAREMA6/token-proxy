// Shared metadata for built-in automation service templates. This module is
// safe to import from both server routes and client components.
const BUILT_IN_AUTOMATION_TEMPLATES = Object.freeze({
  github: Object.freeze({
    name: "GitHub automation",
    label: "GitHub",
    badge: "GH",
    host: "api.github.com",
    skillName: "github-automation",
    description: "Connect a saved GitHub token. The built-in instructions and api.github.com host are fixed.",
  }),
  sanity: Object.freeze({
    name: "Sanity automation",
    label: "Sanity",
    badge: "S",
    host: "api.sanity.io",
    skillName: "sanity-automation",
    description: "Connect a saved account-level Sanity API token. The agent can work across every project the token is permitted to access.",
  }),
  cloudflare: Object.freeze({
    name: "Cloudflare automation",
    label: "Cloudflare",
    badge: "CF",
    host: "api.cloudflare.com",
    skillName: "cloudflare-automation",
    description: "Connect a saved Cloudflare API token. The built-in service is fixed to api.cloudflare.com.",
  }),
  oracle: Object.freeze({
    name: "Oracle automation",
    label: "Oracle",
    badge: "OC",
    host: null,
    skillName: "oracle-automation",
    description: "Connect a saved Oracle Cloud key. Save it first under Add token → Oracle Cloud key: upload the private key file and paste the configuration file preview.",
  }),
  ssh: Object.freeze({
    name: "SSH automation",
    label: "SSH",
    badge: "SSH",
    host: null,
    skillName: null,
    description: "Connect a saved SSH key. Save it first under Add token → SSH key file. Then enter the one host the agent may reach with ssh.",
  }),
  gemini: Object.freeze({
    name: "Gemini automation",
    label: "Gemini",
    badge: "GM",
    host: "generativelanguage.googleapis.com",
    skillName: "gemini-automation",
    description: "Connect a saved Google Gemini API key. The built-in service is fixed to generativelanguage.googleapis.com and sends the key as x-goog-api-key for API requests.",
  }),
  groq: Object.freeze({
    name: "Groq automation",
    label: "Groq",
    badge: "GQ",
    host: "api.groq.com",
    skillName: "groq-automation",
    description: "Connect a saved Groq API key. The built-in service is fixed to api.groq.com and sends the key as Authorization Bearer for API requests.",
  }),
  kilo: Object.freeze({
    name: "Kilo Code automation",
    label: "Kilo Code",
    badge: "KC",
    host: "ai-gateway.kilo.ai",
    skillName: "kilo-automation",
    description: "Connect a saved Kilo Code API key. The built-in service is fixed to ai-gateway.kilo.ai and sends the key as Authorization Bearer for API requests.",
  }),
  nvidia: Object.freeze({
    name: "NVIDIA automation",
    label: "NVIDIA",
    badge: "NV",
    host: "integrate.api.nvidia.com",
    skillName: "nvidia-automation",
    description: "Connect a saved NVIDIA API key. The built-in service is fixed to integrate.api.nvidia.com and sends the key as Authorization Bearer for API requests.",
  }),
  instabox: Object.freeze({
    name: "InstaBox automation",
    label: "InstaBox",
    badge: "IB",
    host: "api.instabox.sh",
    skillName: "instabox-automation",
    description: "Connect a saved InstaBox API key. The built-in service is fixed to api.instabox.sh and sends the key as Authorization Bearer for API requests.",
  }),
  google: Object.freeze({
    name: "Google automation",
    label: "Google",
    badge: "G",
    host: null,
    skillName: "google-automation",
    description: "Connect a Google account saved with Connect Google. The instructions and allowed hosts follow the Google apps and permissions you ticked.",
  }),
});

export const AI_PROVIDER_AUTOMATION_TEMPLATES = Object.freeze(["gemini", "groq", "kilo", "nvidia", "instabox"]);

export const AUTOMATION_TEMPLATE_VALUES = Object.freeze([
  "custom",
  ...Object.keys(BUILT_IN_AUTOMATION_TEMPLATES),
]);

export function getBuiltInAutomationTemplate(template) {
  return typeof template === "string" && Object.hasOwn(BUILT_IN_AUTOMATION_TEMPLATES, template)
    ? BUILT_IN_AUTOMATION_TEMPLATES[template]
    : null;
}

export function isBuiltInAutomationTemplate(template) {
  return Boolean(getBuiltInAutomationTemplate(template));
}

export function isAiProviderAutomationTemplate(template) {
  return AI_PROVIDER_AUTOMATION_TEMPLATES.includes(template);
}

export function automationTemplateTypeLabel(template, type, { direct = "Direct", automation = "Automation" } = {}) {
  const builtIn = getBuiltInAutomationTemplate(template);
  return builtIn ? builtIn.name : type === "automation" ? automation : direct;
}

export function automationTemplateBadge(template, type) {
  const builtIn = getBuiltInAutomationTemplate(template);
  return builtIn ? builtIn.badge : type === "automation" ? "A" : "S";
}

export function automationSkillFilename(template, name) {
  const builtIn = getBuiltInAutomationTemplate(template);
  if (builtIn?.skillName) return `${builtIn.skillName}-SKILL.md`;
  const slug = String(name || "service").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "service";
  return `${slug}-SKILL.md`;
}

// Gemini OpenAI-compatible endpoints (used by clients such as OpenCode) only
// accept a bearer token; the native endpoints take x-goog-api-key.
const GEMINI_OPENAI_PATH = /^\/v1(?:beta)?\/openai\//;

export function applyAutomationAuthHeaders(headers, template, token, path = "") {
  if (!token) return headers;
  if (template === "gemini" && !GEMINI_OPENAI_PATH.test(path)) headers.set("x-goog-api-key", token);
  else headers.set("authorization", `Bearer ${token}`);
  return headers;
}

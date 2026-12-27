// What differs between the services that offer "Connect". Safe to import in the browser.
export const OAUTH_PROVIDERS = Object.freeze({
  github: {
    label: "GitHub", host: "api.github.com", needsClient: true,
    extra: null,
    register: "https://github.com/settings/apps/new",
    steps: [
      "Open the link and create a GitHub App. Any name and homepage address will do.",
      "Callback URL: add the callback address shown below, once for each address you host this app on.",
      "Keep \"Expire user authorization tokens\" ticked. Untick Webhook \"Active\".",
      "Choose the repository permissions you want your agents to have, then create the app.",
      "Copy the Client ID, generate a client secret, and paste both here.",
      "On the app's page choose Install App and pick your repositories. Without this, GitHub shows no repositories.",
    ],
  },
  cloudflare: {
    label: "Cloudflare", host: "api.cloudflare.com", needsClient: true,
    extra: { label: "Scopes", hint: "The scope names you ticked on the OAuth client, separated by spaces. offline_access is added for you." },
    register: "https://dash.cloudflare.com/?to=/:account/oauth-clients",
    steps: [
      "Open the link (Manage account → OAuth clients) and create a client.",
      "Grant types: Authorization Code and Refresh Token. Token authentication: Client Secret POST.",
      "Redirect URL: add the callback address shown below, once for each address you host this app on.",
      "Tick the scopes your agents need, then copy the Client ID, secret and scope names here.",
    ],
  },
  vercel: {
    label: "Vercel", host: "api.vercel.com", needsClient: true,
    extra: { label: "Integration URL slug", hint: "The last part of https://vercel.com/integrations/<slug>." },
    register: "https://vercel.com/dashboard/integrations/console",
    steps: [
      "Open the link and create an integration. Turn on \"Issue Only Short-Lived Access Tokens\".",
      "Redirect URL: the callback address shown below. Vercel allows one, so connect from that address.",
      "Choose the API scopes your agents need.",
      "Copy the slug, Client ID and Client Secret here.",
    ],
  },
  kilo: {
    label: "Kilo Code", host: "ai-gateway.kilo.ai", needsClient: false, extra: null, register: null,
    steps: ["Nothing to register. Press Connect and approve on Kilo's page."],
  },
});

export const OAUTH_PROVIDER_IDS = Object.freeze(Object.keys(OAUTH_PROVIDERS));

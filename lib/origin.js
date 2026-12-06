// Build absolute URLs for the public site, not the container.
//
// On Render the app listens on 0.0.0.0:10000 and sits behind a proxy. In that
// setup req.url can describe the internal bind address, so redirects and
// generated skill URLs must use the forwarded public host instead.
export function publicOrigin(req) {
  const first = (value) => String(value || "").split(",")[0].trim();
  const host = first(req.headers.get("x-forwarded-host")) || first(req.headers.get("host"));
  if (!host) return new URL(req.url).origin;

  const forwardedProto = first(req.headers.get("x-forwarded-proto"));
  const isLocal = /^(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?$/.test(host);
  const proto = forwardedProto || (isLocal ? "http" : "https");

  return `${proto}://${host}`;
}

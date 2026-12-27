// Kilo's OAuth "client ID metadata document": Kilo fetches this to learn who is asking.
import { publicOrigin } from "@/lib/origin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req) {
  const origin = publicOrigin(req);
  return Response.json({
    client_id: origin + "/oauth/kilo-client.json",
    client_name: "Token Proxy",
    redirect_uris: [origin + "/auth/kilo/callback"],
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_method: "none",
  });
}

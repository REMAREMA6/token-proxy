import { Readable } from "node:stream";
import { openMcpDownload, consumeMcpDownload } from "@/lib/mcp-downloads";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req, ctx) {
  const { id } = await ctx.params;
  const download = await openMcpDownload(id);
  if (!download) return Response.json({ error: "Download link is invalid, expired, or already used." }, { status: 404 });
  download.stream.once("close", () => { void consumeMcpDownload(download.file); });
  download.stream.once("error", () => { void consumeMcpDownload(download.file); });
  return new Response(Readable.toWeb(download.stream), {
    headers: {
      "content-type": "application/octet-stream",
      "content-length": String(download.size),
      "content-disposition": 'attachment; filename="proxy-download.bin"',
      "cache-control": "no-store, private",
      "x-content-type-options": "nosniff",
    },
  });
}

export async function HEAD() {
  return new Response(null, { status: 405, headers: { allow: "GET" } });
}

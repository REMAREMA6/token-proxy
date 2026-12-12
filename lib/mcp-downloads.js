import { randomBytes } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, readdir, stat, unlink, rename } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";

const ROOT = path.join(tmpdir(), "token-proxy-mcp-downloads");
export const DOWNLOAD_TTL_MS = 10 * 60 * 1000;
export const DOWNLOAD_MAX_BYTES = Math.min(
  Number.isSafeInteger(Number(process.env.MCP_DOWNLOAD_MAX_BYTES)) && Number(process.env.MCP_DOWNLOAD_MAX_BYTES) > 0
    ? Number(process.env.MCP_DOWNLOAD_MAX_BYTES) : 1024 * 1024 * 1024,
  1024 * 1024 * 1024,
);

export async function storeMcpDownload(body) {
  if (!body) throw new Error("The provider returned no file body.");
  await mkdir(ROOT, { recursive: true, mode: 0o700 });
  const now = Date.now();
  for (const name of await readdir(ROOT).catch(() => [])) {
    if (!/^[a-f0-9]{64}(?:\\.claimed)?$/.test(name)) continue;
    const file = path.join(ROOT, name);
    const info = await stat(file).catch(() => null);
    if (!info || now - info.mtimeMs > DOWNLOAD_TTL_MS) await unlink(file).catch(() => {});
  }
  const id = randomBytes(32).toString("hex");
  const file = path.join(ROOT, id);
  let bytes = 0;
  const limited = new TransformStream({
    transform(chunk, controller) {
      bytes += chunk.byteLength;
      if (bytes > DOWNLOAD_MAX_BYTES) throw new RangeError("MCP download exceeds the configured 1 GiB limit.");
      controller.enqueue(chunk);
    },
  });
  try {
    await pipeline(Readable.fromWeb(body.pipeThrough(limited)), createWriteStream(file, { flags: "wx", mode: 0o600 }));
    const expiry = setTimeout(() => { void unlink(file).catch(() => {}); }, DOWNLOAD_TTL_MS);
    expiry.unref?.();
    return { id, bytes };
  } catch (error) {
    await unlink(file).catch(() => {});
    throw error;
  }
}

export async function openMcpDownload(id) {
  if (typeof id !== "string" || !/^[a-f0-9]{64}$/.test(id)) return null;
  const original = path.join(ROOT, id);
  const file = path.join(ROOT, id + ".claimed");
  try { await rename(original, file); } catch { return null; }
  const info = await stat(file).catch(() => null);
  if (!info || Date.now() - info.mtimeMs > DOWNLOAD_TTL_MS) {
    await unlink(file).catch(() => {});
    return null;
  }
  return { stream: createReadStream(file), file, size: info.size };
}

export async function consumeMcpDownload(file) {
  await unlink(file).catch(() => {});
}

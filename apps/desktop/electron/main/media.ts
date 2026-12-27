import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { protocol } from "electron";
import { MEDIA_SCHEME, vaultMediaPlace } from "../../shared/vault-media";
import { classifyKnownName } from "../native/files/classification";
import { resolveInVault } from "../native/path";

/** Call before the app is ready. Players ask for parts of a file here. */
export function allowMedia(): void {
  protocol.registerSchemesAsPrivileged([
    { scheme: MEDIA_SCHEME, privileges: { secure: true, stream: true } },
  ]);
}

/** Serves sound and video from open Vaults, and nothing else. */
export function serveMedia(vaultRoot: (vaultId: string) => string): void {
  protocol.handle(MEDIA_SCHEME, (request) => {
    try {
      const place = vaultMediaPlace(request.url);
      if (!place) return new Response(null, { status: 404 });
      return mediaResponse(
        resolveInVault(vaultRoot(place.vaultId), place.path),
        request.headers.get("range"),
      );
    } catch {
      return new Response(null, { status: 404 });
    }
  });
}

export function mediaResponse(file: string, range: string | null): Response {
  const type = classifyKnownName(path.basename(file));
  if (type?.kind !== "audio" && type?.kind !== "video")
    return new Response(null, { status: 404 });
  const { size } = fs.statSync(file);
  const part = byteRange(range, size);
  if (part === "outside")
    return new Response(null, {
      status: 416,
      headers: { "Content-Range": `bytes */${size}` },
    });
  const { start, end } = part ?? { start: 0, end: size - 1 };
  const headers = {
    "Accept-Ranges": "bytes",
    "Content-Length": String(end - start + 1),
    "Content-Type": type.mimeType ?? "application/octet-stream",
    ...(part ? { "Content-Range": `bytes ${start}-${end}/${size}` } : {}),
  };
  const body = size
    ? (Readable.toWeb(
        fs.createReadStream(file, { start, end }),
      ) as ReadableStream)
    : null;
  return new Response(body, { status: part ? 206 : 200, headers });
}

/** The asked part of a file. Nothing when the whole file is asked for. */
export function byteRange(
  header: string | null,
  size: number,
): { start: number; end: number } | "outside" | undefined {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header ?? "");
  if (!match || (!match[1] && !match[2])) return undefined;
  const [, first, last] = match;
  const start = first ? Number(first) : Math.max(0, size - Number(last));
  const end = first && last ? Math.min(Number(last), size - 1) : size - 1;
  return start > end || start >= size ? "outside" : { start, end };
}

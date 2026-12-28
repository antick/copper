import { copperInvoke } from "@/lib/copper/invoke";

export interface Backlink {
  sourcePath: string;
  targetRaw: string;
  line?: number;
  column?: number;
  citation?: string;
  section?: string;
  excerpt?: string;
  targetHeading?: string;
}

export function list(vaultId: string, path: string): Promise<Backlink[]> {
  return copperInvoke<Backlink[]>("list_backlinks", {
    vaultId,
    path,
  });
}

export interface NoteMention {
  path: string;
  title: string;
  snippet: { before: string; match: string; after: string };
}

/** Notes that name this one without a link to it. */
export function mentions(vaultId: string, path: string) {
  return copperInvoke<NoteMention[]>("list_mentions", { vaultId, path });
}

/** Turns the mentions in `sources` into links to the note at `path`. */
export function linkMentions(
  vaultId: string,
  path: string,
  sources: string[],
): Promise<{ linked: string[]; failed: number; locked?: string[] }> {
  return copperInvoke("link_mentions", { vaultId, path, sources });
}

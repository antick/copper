import type { QueryClient } from "@tanstack/react-query";

export const vaultKeys = {
  all: ["vaults"] as const,
  detail: (vaultId: string) => ["vault", vaultId] as const,
  tree: (vaultId: string) => ["vault", vaultId, "tree"] as const,
  notes: (vaultId: string, scope: string) =>
    ["vault", vaultId, "notes", scope] as const,
  /** The companion note of a PDF. */
  libraryNote: (vaultId: string, pdfPath: string) =>
    ["vault", vaultId, "library-note", pdfPath] as const,
};

/**
 * Reads files again after a rename, because Copper also rewrites the links in
 * companion notes and boards that are open. Views of the old path are left
 * out: they close.
 */
export async function refreshAfterRename(
  client: QueryClient,
  vaultId: string,
  from: string,
) {
  await Promise.all([
    client.invalidateQueries({
      queryKey: ["file", vaultId],
      predicate: ({ queryKey }) => {
        const path = String(queryKey[2]);
        return path !== from && !path.startsWith(`${from}/`);
      },
    }),
    client.invalidateQueries({ queryKey: ["vault", vaultId, "library-note"] }),
  ]);
}

// Any source may add or remove a link to a different open note.
export function invalidateBacklinks(client: QueryClient, vaultId: string) {
  return client.invalidateQueries({
    queryKey: ["file", vaultId],
    predicate: ({ queryKey }) => queryKey[3] === "backlinks",
  });
}

// A full scan also updates Journal entries and read warnings. Invalidate
// inactive views too, so a quick Vault reopen cannot reuse pre-scan data.
export async function invalidateIndexedViews(
  client: QueryClient,
  vaultId: string,
) {
  await Promise.all([
    invalidateBacklinks(client, vaultId),
    client.invalidateQueries({ queryKey: ["vault", vaultId, "notes"] }),
    client.invalidateQueries({ queryKey: ["vault", vaultId, "journal"] }),
  ]);
}

import type { QueryClient } from "@tanstack/react-query";

export const vaultKeys = {
  all: ["vaults"] as const,
  detail: (vaultId: string) => ["vault", vaultId] as const,
  tree: (vaultId: string) => ["vault", vaultId, "tree"] as const,
  notes: (vaultId: string, scope: string) =>
    ["vault", vaultId, "notes", scope] as const,
};

// A full scan also updates Journal entries and read warnings. Invalidate
// inactive views too, so a quick Vault reopen cannot reuse pre-scan data.
export async function invalidateIndexedViews(
  client: QueryClient,
  vaultId: string,
) {
  await Promise.all(
    ["notes", "journal"].map((view) =>
      client.invalidateQueries({ queryKey: ["vault", vaultId, view] }),
    ),
  );
}

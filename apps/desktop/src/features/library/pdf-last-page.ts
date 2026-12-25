/** The last page read in each PDF, kept on this computer by path. */

const prefix = (vaultId: string) => `pdf:${vaultId}:`;

export function savedPage(vaultId: string, path: string): number | null {
  try {
    const page = Number(localStorage.getItem(prefix(vaultId) + path));
    return Number.isInteger(page) && page > 0 ? page : null;
  } catch {
    return null;
  }
}

export function savePage(vaultId: string, path: string, page: number) {
  try {
    localStorage.setItem(prefix(vaultId) + path, String(page));
  } catch {
    // Storage can be full or disabled; the page is only a convenience.
  }
}

/** Follows a PDF, or a folder of them, that was renamed or moved. */
export function renameSavedPages(vaultId: string, from: string, to: string) {
  try {
    const start = prefix(vaultId);
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(start)) continue;
      const path = key.slice(start.length);
      if (path !== from && !path.startsWith(`${from}/`)) continue;
      const page = savedPage(vaultId, path);
      localStorage.removeItem(key);
      if (page) savePage(vaultId, to + path.slice(from.length), page);
    }
  } catch {
    // Without storage there is nothing to follow.
  }
}

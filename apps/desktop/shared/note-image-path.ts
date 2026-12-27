import { linkedPath } from "./vault-links";

/**
 * Vault paths an image reference in a note can mean, in the order to try them.
 * Standard Markdown resolves `![](icon.png)` from the note's folder. Images
 * dropped into a note are inserted with paths from the Vault root, so those
 * are tried next. References that leave the Vault are refused.
 */
export function noteImageCandidates(notePath: string, ref: string) {
  const clean = linkedPath(ref.split(/[?#]/)[0] ?? "");
  const resolve = (base: string[]) => {
    const parts = [...base];
    for (const piece of clean.split("/")) {
      if (piece === "..") {
        if (!parts.pop()) return undefined;
      } else if (piece && piece !== ".") parts.push(piece);
    }
    return parts.length ? parts.join("/") : undefined;
  };
  const candidates = [
    resolve(notePath.split("/").slice(0, -1)),
    resolve([]),
  ].filter((path): path is string => Boolean(path));
  return [...new Set(candidates)];
}

/** Load the first candidate that `load` can read. */
export async function loadFirstCandidate<T>(
  candidates: readonly string[],
  load: (path: string) => Promise<T | undefined>,
) {
  let failure: unknown = new Error("Image not found");
  for (const path of candidates) {
    try {
      const result = await load(path);
      if (result !== undefined) return result;
    } catch (cause) {
      failure = cause;
    }
  }
  throw failure;
}

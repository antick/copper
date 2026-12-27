import { kindOfName } from "./file-kinds";
import { noteImageCandidates } from "./note-image-path";
import { linkTarget } from "./vault-links";

/** Finds the Vault file that a name in a note means: near it, then anywhere. */
export function vaultFileFinder(files: readonly string[]) {
  const present = new Set(files);
  /** Paths by the name of their file, the shortest one first. */
  const named = new Map<string, string[]>();
  const nameOf = (path: string) =>
    path.slice(path.lastIndexOf("/") + 1).toLowerCase();
  for (const path of [...files].sort((a, b) => a.length - b.length)) {
    const known = named.get(nameOf(path));
    if (known) known.push(path);
    else named.set(nameOf(path), [path]);
  }
  return (from: string, ref: string): string | undefined => {
    const near = noteImageCandidates(from, linkTarget(ref)).find((path) =>
      present.has(path),
    );
    if (near) return near;
    const wanted = ref.toLowerCase();
    return named
      .get(nameOf(ref))
      ?.find((path) => `/${path.toLowerCase()}`.endsWith(`/${wanted}`));
  };
}

export const findVaultFile = (
  files: readonly string[],
  from: string,
  ref: string,
): string | undefined => vaultFileFinder(files)(from, ref);

/**
 * The file that a wiki link names, when its name is not that of a note. Without
 * such a file the link can mean a note with a name such as "Node.js".
 */
export const linkedFile = (
  files: readonly string[],
  from: string,
  name: string,
): string | undefined =>
  (kindOfName(name) ?? "markdown") === "markdown"
    ? undefined
    : findVaultFile(files, from, name);

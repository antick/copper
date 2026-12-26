import { noteImageCandidates } from "@/features/editor/note-image-path";

/** The Vault file that a name in a note means: near the note, then anywhere. */
export function findVaultFile(
  files: readonly string[],
  from: string,
  ref: string,
): string | undefined {
  const present = new Set(files);
  const near = noteImageCandidates(from, encodeURI(ref)).find((path) =>
    present.has(path),
  );
  if (near) return near;
  const wanted = ref.toLowerCase();
  return files
    .filter(
      (path) =>
        path.toLowerCase() === wanted ||
        path.toLowerCase().endsWith(`/${wanted}`),
    )
    .sort((a, b) => a.length - b.length)[0];
}

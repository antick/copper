import { journalLinkableNotes } from "@/features/journal/journal-notes";
import { copper } from "@/lib/copper";
import { fileStem } from "@/lib/paths";
import { wikiNamer } from "../../../shared/link-namer";
import { createNoteResolver } from "../../../shared/link-resolver";
import { linkTarget, relativePath } from "../../../shared/vault-links";

/** Reads and writes links in a Vault where notes can share a name. */
export function noteLinks(notes: readonly { path: string; title: string }[]) {
  const name = wikiNamer(notes);
  return {
    /** The note that a wiki link opens. */
    find: createNoteResolver(notes),
    name,
    /** A link to a note, for the text of another one. */
    write(place: string, target: string) {
      const own = name(target);
      const stem = fileStem(target);
      if (own === null)
        return `[${stem}](${linkTarget(relativePath(place, target))})`;
      return own === stem ? `[[${own}]]` : `[[${own}|${stem}]]`;
    },
  };
}
export type NoteLinks = ReturnType<typeof noteLinks>;

/** For the files of a Vault, and notes that were only just made. */
export const loadNoteLinks = async (
  vaultId: string,
  files: readonly string[],
) =>
  noteLinks(
    journalLinkableNotes(files, await copper.search.notes(vaultId, "all")),
  );

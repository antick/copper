import { fitsWikiLink } from "./note-links";

const stemOf = (path: string) =>
  (path.split("/").at(-1) ?? path).replace(/(?!^)\.[^.]+$/, "");

/**
 * Names notes in wiki links: the file name when only one note answers to it,
 * and the Vault path otherwise. Null when the name can't stand in a wiki link.
 */
export function wikiNamer(
  notes: readonly { path: string; title: string }[],
): (path: string, usePath?: boolean) => string | null {
  const owners = new Map<string, Set<string>>();
  for (const note of notes)
    for (const name of [stemOf(note.path), note.title]) {
      const key = name.toLowerCase();
      const found = owners.get(key);
      if (found) found.add(note.path);
      else owners.set(key, new Set([note.path]));
    }
  return (path, usePath = false) => {
    const stem = stemOf(path);
    const alone = (owners.get(stem.toLowerCase())?.size ?? 0) <= 1;
    // Wiki links leave out `.md` but need any other extension.
    const name = alone && !usePath ? stem : path.replace(/\.md$/i, "");
    return fitsWikiLink(name) ? name : null;
  };
}

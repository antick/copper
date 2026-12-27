import { foldText } from "../../shared/find-lines";
import { wikiNamer } from "../../shared/link-namer";
import { noteParagraphs } from "../../shared/note-blocks";
import { fitsWikiLink } from "../../shared/note-links";
import type { ParagraphSuggestion } from "../../shared/paragraph-suggestion";
import { openIndex } from "./index/db";
import { linkableNotes } from "./note-links";
import { searchNotes } from "./search";

const LIMIT = 12;

/** Paragraphs with some words, first from the note that is being written. */
export function suggestParagraphs(
  dbPath: string,
  query: string,
  from: string,
  hidden: readonly string[] = [],
): ParagraphSuggestion[] {
  const words = foldText(query).split(/\s+/).filter(Boolean);
  const paths = [
    from,
    ...(words.length
      ? searchNotes(dbPath, query, { hidden })
          .map(({ path }) => path)
          .filter((path) => path !== from && /\.(md|markdown)$/i.test(path))
      : []),
  ];
  const nameOf = wikiNamer(linkableNotes(dbPath));
  const db = openIndex(dbPath);
  try {
    const read = db.prepare(
      "SELECT f.title, n.body FROM files f JOIN note_texts n ON n.id = f.id WHERE f.path = ?",
    );
    const found: ParagraphSuggestion[] = [];
    for (const path of paths) {
      const note = read.get(path) as
        | { title: string; body: string }
        | undefined;
      if (!note) continue;
      for (const paragraph of noteParagraphs(note.body)) {
        const folded = foldText(paragraph.text);
        if (!words.every((word) => folded.includes(word))) continue;
        const name = path === from ? "" : nameOf(path);
        found.push({
          path,
          title: note.title,
          from: paragraph.from,
          text: paragraph.text,
          ...(paragraph.id ? { id: paragraph.id } : {}),
          link: name === null || !fitsWikiLink(name) ? null : name,
        });
        if (found.length === LIMIT) return found;
      }
    }
    return found;
  } finally {
    db.close();
  }
}

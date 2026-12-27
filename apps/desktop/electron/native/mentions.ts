import path from "node:path";
import { wikiNamer } from "../../shared/link-namer";
import {
  type MentionSnippet,
  readMentions,
  replaceMentions,
} from "../../shared/mentions";
import { indexQuery } from "../../shared/search-text";
import { linkTarget, relativePath } from "../../shared/vault-links";
import { backlinksFor } from "./backlinks";
import { readFile, saveFile } from "./files/service";
import { openIndex } from "./index/db";
import { isLockError, sameLocks } from "./locks";
import { linkableNotes } from "./note-links";
import { visibleFolders, visibleNotes } from "./visible-notes";

export interface NoteMention {
  path: string;
  title: string;
  snippet: MentionSnippet;
}

const MENTION_LIMIT = 50;
/** Notes to read for a name that is also a common word. */
const CANDIDATE_LIMIT = 300;

function namesOf(dbPath: string, notePath: string): string[] {
  const db = openIndex(dbPath);
  try {
    const row = db
      .prepare("SELECT title FROM files WHERE path = ?")
      .get(notePath) as { title: string } | undefined;
    const names = [row?.title ?? "", path.posix.parse(notePath).name];
    return names.filter((name) => name && !/^untitled( \d+)?$/i.test(name));
  } finally {
    db.close();
  }
}

/** Notes that name this one without a link to it, most recent first. */
export function unlinkedMentions(
  root: string,
  dbPath: string,
  notePath: string,
  hidden: readonly string[] = [],
): NoteMention[] {
  const names = namesOf(dbPath, notePath);
  const query = names
    .filter((name) => /[\p{L}\p{N}]/u.test(name))
    .map((name) => indexQuery(name, true))
    .join(" OR ");
  if (!query) return [];
  const linked = new Set(
    backlinksFor(dbPath, notePath).map((link) => link.sourcePath),
  );
  const db = openIndex(dbPath);
  let rows: { path: string; title: string }[];
  try {
    rows = db
      .prepare(
        `SELECT f.path, f.title FROM fts_notes n
         JOIN files f ON f.id = n.rowid
         WHERE fts_notes MATCH ? AND f.path <> ?
           AND f.path NOT LIKE 'Archive/%'
           AND ${visibleNotes("f.path")}${visibleFolders(hidden, "f.path")}
         ORDER BY f.mtime_ns DESC
         LIMIT ${CANDIDATE_LIMIT}`,
      )
      .all(`body : (${query})`, notePath) as typeof rows;
  } finally {
    db.close();
  }
  const mentions: NoteMention[] = [];
  for (const row of rows) {
    if (linked.has(row.path)) continue;
    let source: string;
    try {
      [source] = readFile(root, row.path);
    } catch {
      // The file went away after it was indexed.
      continue;
    }
    const snippet = readMentions(source, names);
    if (snippet) mentions.push({ ...row, snippet });
    if (mentions.length === MENTION_LIMIT) break;
  }
  return mentions;
}

export interface LinkedMentions {
  linked: string[];
  failed: number;
  /** Locked notes, which keep their text. */
  locked: string[];
}

/** Turns the mentions of a note into links in the notes that are named. */
export function linkMentions(
  root: string,
  dbPath: string,
  notePath: string,
  sources: readonly string[],
): LinkedMentions {
  const names = namesOf(dbPath, notePath);
  const name = wikiNamer(linkableNotes(dbPath))(notePath);
  const result: LinkedMentions = { linked: [], failed: 0, locked: [] };
  sameLocks()(() => {
    for (const source of new Set(sources)) {
      if (source === notePath) continue;
      try {
        const [contents, revision] = readFile(root, source);
        const next = replaceMentions(contents, names, (written, line) => {
          if (name === null)
            return `[${written}](${linkTarget(relativePath(source, notePath))})`;
          if (written === name) return `[[${name}]]`;
          // A bare bar would start a new cell in a table.
          return `[[${name}${line.includes("|") ? "\\|" : "|"}${written}]]`;
        });
        if (next === contents) continue;
        saveFile(root, source, next, revision.hash);
        result.linked.push(source);
      } catch (error) {
        if (isLockError(error)) result.locked.push(source);
        else result.failed += 1;
      }
    }
  });
  return result;
}

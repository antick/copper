import fs from "node:fs";
import path from "node:path";
import { kindOfName } from "../../shared/file-kinds";
import { JOURNAL_DIR } from "../../shared/journal";
import { changeLinks, fitsWikiLink } from "../../shared/note-links";
import {
  relativePath,
  resolveVaultPath,
  unarchivedPath,
} from "../../shared/vault-links";
import { readFile } from "./files/service";
import { openIndex } from "./index/db";
import { createLinkResolver } from "./index/indexer";
import { resolveInVault, toPosix } from "./path";

export interface IndexedNote {
  path: string;
  title: string;
}

const stemOf = (notePath: string) => path.posix.parse(notePath).name;
/** Wiki links leave out `.md` but need any other extension. */
const withoutMd = (notePath: string) => notePath.replace(/\.md$/i, "");

/**
 * Names notes in wiki links: the file name when only one note answers to it,
 * and the Vault path otherwise. Null when the name can't stand in a wiki link.
 */
export function wikiNamer(notes: readonly IndexedNote[]) {
  const owners = new Map<string, Set<string>>();
  for (const note of notes)
    for (const name of [stemOf(note.path), note.title]) {
      const key = name.toLowerCase();
      const found = owners.get(key);
      if (found) found.add(note.path);
      else owners.set(key, new Set([note.path]));
    }
  return (notePath: string, usePath = false): string | null => {
    const stem = stemOf(notePath);
    const alone = (owners.get(stem.toLowerCase())?.size ?? 0) <= 1;
    const name = alone && !usePath ? stem : withoutMd(notePath);
    return fitsWikiLink(name) ? name : null;
  };
}

/** Notes a wiki link can lead to. Journal entries have no names of their own. */
export function linkableNotes(dbPath: string): IndexedNote[] {
  const db = openIndex(dbPath);
  try {
    return db
      .prepare("SELECT path, title FROM files WHERE path NOT GLOB ?")
      .all(`${JOURNAL_DIR}/*`) as IndexedNote[];
  } finally {
    db.close();
  }
}

export interface LinkEdit {
  source: string;
  place: string;
  contents: string;
  next: string;
  hash: string;
}

export interface LinkPreview {
  edits: LinkEdit[];
  unchecked: boolean;
}

export interface LinkRename {
  /** Vault paths of the notes that changed. */
  updated: string[];
  /** Notes with links that could not be changed. */
  failed: number;
}

/**
 * Plans link edits before Copper moves a file or folder: wiki
 * links and Markdown links in every note, and the relative links of a note
 * that moved itself. Links in code stay as they are. Call it while the index
 * still describes the Vault from before the rename.
 */
export function followLinkRename(
  root: string,
  dbPath: string,
  fromInput: string,
  to: string,
  preview: (edit: LinkEdit) => void,
): number {
  const from = toPosix(fromInput);
  let failed = 0;
  if (from === to) return failed;
  const moved = (value: string) =>
    value === from
      ? to
      : value.startsWith(`${from}/`)
        ? `${to}${value.slice(from.length)}`
        : value;
  const before = linkableNotes(dbPath);
  const after = before.map((note) => {
    const next = moved(note.path);
    // A note without a title of its own is called after its file.
    return {
      path: next,
      title: note.title === stemOf(note.path) ? stemOf(next) : note.title,
    };
  });
  const resolveBefore = createLinkResolver(before);
  const resolveAfter = createLinkResolver(after);
  const nameOf = wikiNamer(after);

  /** The new name of a file that is not a note, or null when it stays. */
  const file = (name: string) => {
    if (moved(name) !== name) return moved(name);
    const last = path.posix.basename(to);
    return name === path.posix.basename(from) && name !== last ? last : null;
  };
  /** The new target of a wiki link, or null when it still leads there. */
  const wiki = (note: string) => {
    if ((kindOfName(note) ?? "markdown") !== "markdown") return file(note);
    const target = resolveBefore(note);
    if (!target) return null;
    const wanted = moved(target);
    const written = stemOf(note.replace(/\.md$/i, "") || note).toLowerCase();
    const renamed =
      stemOf(target) !== stemOf(wanted) &&
      written === stemOf(target).toLowerCase();
    if (resolveAfter(note) === wanted && !renamed) return null;
    const name = nameOf(wanted, note.includes("/"));
    if (name === null) return { path: wanted };
    return /\.md$/i.test(note) ? `${name}.md` : name;
  };

  const sources = new Set<string>();
  const db = openIndex(dbPath);
  try {
    for (const link of db
      .prepare("SELECT source_path AS source, target_raw AS target FROM links")
      .iterate() as Iterable<{ source: string; target: string }>)
      if (!sources.has(link.source) && wiki(link.target) !== null)
        sources.add(link.source);
    // The index does not list Markdown links, so read the notes that have any.
    for (const row of db
      .prepare(
        "SELECT f.path FROM files f JOIN note_texts n ON n.id = f.id WHERE body LIKE '%](%' OR body LIKE '%]:%'",
      )
      .iterate() as Iterable<{ path: string }>)
      sources.add(row.path);
  } finally {
    db.close();
  }

  const exists = (relative: string) => {
    try {
      return fs.existsSync(resolveInVault(root, relative));
    } catch {
      return false;
    }
  };
  for (const source of sources) {
    const place = moved(source);
    // An archived note's relative links lead from where it used to be.
    const oldFolder = path.posix.dirname(unarchivedPath(source));
    const home = unarchivedPath(place);
    const change = (written: string): string | null => {
      const target = resolveVaultPath(
        oldFolder === "." ? "" : oldFolder,
        written,
      );
      if (target && exists(target)) {
        if (source === place && moved(target) === target) return null;
        const next = relativePath(home, moved(target));
        const same = path.posix.normalize(written) === next;
        return same ? null : next;
      }
      // Images can also be written as a path from the Vault root.
      const rooted = resolveVaultPath("", written);
      return rooted && moved(rooted) !== rooted && exists(rooted)
        ? moved(rooted)
        : null;
    };
    try {
      const [contents, revision] = readFile(root, source);
      const next = changeLinks(contents, {
        wiki: (note) => {
          const name = wiki(note);
          return name !== null && typeof name === "object"
            ? { destination: relativePath(home, name.path) }
            : name;
        },
        path: change,
      });
      if (next === contents) continue;
      preview({ source, place, contents, next, hash: revision.hash });
    } catch {
      // Keep the other edits and report the failed inspection in the review.
      failed += 1;
    }
  }
  return failed;
}

import { isDeepStrictEqual } from "node:util";
import {
  isTag,
  propertyTags,
  type TagCount,
  type TagRename,
  tagCovers,
  tagPlaces,
} from "../../shared/tags";
import { CopperError } from "./errors";
import { readFile, saveFile } from "./files/service";
import { openIndex } from "./index/db";
import { isLockError, sameLocks } from "./locks";
import { parseFrontmatter } from "./markdown/frontmatter";
import { keepUndo, type NoteEdit } from "./undo-edits";
import { visibleFolders, visibleNotes } from "./visible-notes";

function tagRows(dbPath: string, hidden: readonly string[]) {
  const db = openIndex(dbPath);
  try {
    return db
      .prepare(
        `SELECT DISTINCT file_path AS path, tag FROM tags
         WHERE file_path NOT LIKE 'Archive/%'
           AND ${visibleNotes("file_path")}${visibleFolders(hidden, "file_path")}
         ORDER BY file_path`,
      )
      .all() as { path: string; tag: string }[];
  } finally {
    db.close();
  }
}

/** Tags of notes with how many notes have each, spelled the common way. */
export function listTags(
  dbPath: string,
  hidden: readonly string[] = [],
): TagCount[] {
  const found = new Map<
    string,
    { notes: Set<string>; names: Map<string, number> }
  >();
  for (const { path, tag } of tagRows(dbPath, hidden)) {
    const key = tag.toLowerCase();
    const entry = found.get(key) ?? { notes: new Set(), names: new Map() };
    entry.notes.add(path);
    entry.names.set(tag, (entry.names.get(tag) ?? 0) + 1);
    found.set(key, entry);
  }
  return [...found.values()]
    .map(({ notes, names }) => ({
      tag: [...names].sort((a, b) => b[1] - a[1])[0][0],
      count: notes.size,
    }))
    .sort((a, b) => a.tag.localeCompare(b.tag));
}

const renamed = (tag: string, from: string, to: string) =>
  tagCovers(from, tag) ? to + tag.slice(from.length) : tag;

/** Changes a tag in the text and in the `tags` property of a note. */
export function renameTagIn(source: string, from: string, to: string): string {
  const { values, body } = parseFrontmatter(source);
  const head = source.slice(0, source.length - body.length);
  let text = body;
  for (const place of tagPlaces(body).reverse())
    if (tagCovers(from, place.tag))
      text =
        text.slice(0, place.from) +
        renamed(place.tag, from, to) +
        text.slice(place.to);
  if (!propertyTags(values.tags).some((tag) => tagCovers(from, tag)))
    return head + text;
  // Only the tags property changes, so comments and order stay.
  const next = head.replace(
    /^(tags[ \t]*:)([\s\S]*?)(?=\n[^\s#-]|\n---)/m,
    (_, name: string, list: string) =>
      name + list.replace(/[^\s,[\]"'#]+/g, (word) => renamed(word, from, to)),
  );
  const expected = {
    ...values,
    tags:
      typeof values.tags === "string"
        ? values.tags.replace(/[^\s,#]+/g, (word) => renamed(word, from, to))
        : (values.tags as unknown[]).map((tag) =>
            typeof tag === "string"
              ? tag.replace(/[^#]+/, (word) => renamed(word, from, to))
              : tag,
          ),
  };
  if (!isDeepStrictEqual(parseFrontmatter(next + text).values, expected))
    throw CopperError.invalid("The tags are written in an unusual way.");
  return next + text;
}

/** Renames a tag and the ones below it in every note. */
export function renameTag(
  root: string,
  dbPath: string,
  from: string,
  to: string,
  hidden: readonly string[] = [],
): TagRename {
  if (!isTag(to))
    throw CopperError.invalid(
      "A tag has letters, numbers, - and _, with / between levels, and is not only a number.",
    );
  if (from === to) throw CopperError.invalid("Choose a new name.");
  const paths = [
    ...new Set(
      tagRows(dbPath, hidden)
        .filter(({ tag }) => tagCovers(from, tag))
        .map(({ path }) => path),
    ),
  ];
  const edits: NoteEdit[] = [];
  const failed: string[] = [];
  const locked: string[] = [];
  sameLocks()(() => {
    for (const path of paths)
      try {
        const [contents, revision] = readFile(root, path);
        const next = renameTagIn(contents, from, to);
        if (next === contents) continue;
        const { hash } = saveFile(root, path, next, revision.hash);
        edits.push({ path, contents, hash });
      } catch (error) {
        (isLockError(error) ? locked : failed).push(path);
      }
  });
  const undo = keepUndo(root, edits);
  return {
    changed: edits.map(({ path }) => path),
    failed,
    locked,
    ...(undo ? { undo } : {}),
  };
}

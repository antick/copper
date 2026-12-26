import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import {
  type PropertyRename,
  propertyNameProblem,
} from "../../shared/property-names";
import { CopperError } from "./errors";
import { readFile, saveFile } from "./files/service";
import { openIndex } from "./index/db";
import { parseFrontmatter } from "./markdown/frontmatter";
import { visibleFolders, visibleNotes } from "./search";

interface Undo {
  token: string;
  root: string;
  edits: { path: string; contents: string; hash: string }[];
}
// Only the last rename, in memory. Text to restore never comes from the page.
let last: Undo | undefined;

/** Changes the name on its own line, so the rest of the file stays as it is. */
export function renameInFrontmatter(
  source: string,
  from: string,
  to: string,
): string | null {
  const { values } = parseFrontmatter(source);
  if (!Object.hasOwn(values, from)) return null;
  const end = source.indexOf("\n---", 3);
  const block = source.slice(0, end);
  const names = [from, JSON.stringify(from), `'${from.replaceAll("'", "''")}'`];
  const written = /^[\p{L}_][\p{L}\p{N}_ -]*$/u.test(to)
    ? to
    : JSON.stringify(to);
  for (const name of names) {
    const at = block.search(
      new RegExp(
        `(?<=\\n)${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?=[ \\t]*:(?:\\s|$))`,
      ),
    );
    if (at < 0) continue;
    const next = source.slice(0, at) + written + source.slice(at + name.length);
    // Read it back, so a name in an odd place never damages a note.
    const { [from]: value, ...others } = values;
    if (
      isDeepStrictEqual(parseFrontmatter(next).values, {
        ...others,
        [to]: value,
      })
    )
      return next;
  }
  throw CopperError.invalid("The properties are written in an unusual way.");
}

export function renameProperty(
  root: string,
  dbPath: string,
  from: string,
  to: string,
  hidden: readonly string[] = [],
): PropertyRename {
  const problem = propertyNameProblem(from) ?? propertyNameProblem(to);
  if (problem) throw CopperError.invalid(problem);
  if (from === to) throw CopperError.invalid("Choose a new name.");
  const db = openIndex(dbPath);
  let paths: string[];
  try {
    paths = (
      db
        .prepare(
          `SELECT path, frontmatter_json AS frontmatter FROM files
           WHERE path NOT LIKE 'Archive/%'
             AND ${visibleNotes()}${visibleFolders(hidden)} ORDER BY path`,
        )
        .all() as { path: string; frontmatter: string | null }[]
    )
      .filter(({ frontmatter }) => {
        try {
          return Object.hasOwn(JSON.parse(frontmatter ?? "{}"), from);
        } catch {
          return false;
        }
      })
      .map(({ path }) => path);
  } finally {
    db.close();
  }
  const result: PropertyRename = { changed: [], taken: [], failed: [] };
  const edits: Undo["edits"] = [];
  for (const path of paths) {
    try {
      const [contents, revision] = readFile(root, path);
      if (Object.hasOwn(parseFrontmatter(contents).values, to)) {
        result.taken.push(path);
        continue;
      }
      const next = renameInFrontmatter(contents, from, to);
      if (next === null) continue;
      const { hash } = saveFile(root, path, next, revision.hash);
      edits.push({ path, contents, hash });
      result.changed.push(path);
    } catch {
      result.failed.push(path);
    }
  }
  if (edits.length) {
    const token = randomUUID();
    last = { token, root, edits };
    setTimeout(() => {
      if (last?.token === token) last = undefined;
    }, 60_000).unref();
    result.undo = token;
  }
  return result;
}

/** Puts back the notes that did not change since the rename. */
export function undoPropertyRename(
  root: string,
  token: string,
): PropertyRename {
  if (last?.token !== token || last.root !== root)
    throw CopperError.invalid("Undo expired. No notes were changed.");
  const { edits } = last;
  last = undefined;
  const result: PropertyRename = { changed: [], taken: [], failed: [] };
  for (const { path, contents, hash } of edits) {
    try {
      saveFile(root, path, contents, hash);
      result.changed.push(path);
    } catch {
      result.failed.push(path);
    }
  }
  return result;
}

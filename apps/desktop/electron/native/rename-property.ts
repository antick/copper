import { isDeepStrictEqual } from "node:util";
import {
  type PropertyRename,
  propertyNameProblem,
} from "../../shared/property-names";
import { CopperError } from "./errors";
import { readFile, saveFile } from "./files/service";
import { openIndex } from "./index/db";
import { isLockError, sameLocks } from "./locks";
import { parseFrontmatter } from "./markdown/frontmatter";
import { keepUndo, type NoteEdit } from "./undo-edits";
import { visibleFolders, visibleNotes } from "./visible-notes";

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
  const result: PropertyRename = {
    changed: [],
    taken: [],
    failed: [],
    locked: [],
  };
  const edits: NoteEdit[] = [];
  sameLocks()(() => {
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
      } catch (error) {
        (isLockError(error) ? result.locked : result.failed).push(path);
      }
    }
  });
  const undo = keepUndo(root, edits);
  if (undo) result.undo = undo;
  return result;
}

import type Database from "better-sqlite3";
import { findTermLines, foldText } from "../../shared/find-lines";
import {
  dateRange,
  type NoteQuery,
  parseNoteQuery,
  propertyPasses,
  type QueryClause,
  textClauses,
} from "../../shared/note-query";
import { indexQuery, wordStem } from "../../shared/search-text";
import { visibleFolders, visibleNotes } from "./visible-notes";

export interface NoteSearchOptions {
  archive?: boolean;
  hidden?: readonly string[];
  /** Accept notes with any of the words instead of all. */
  any?: boolean;
  /** The note that `links-to:this` means. */
  self?: string;
  /** Groups of words that mean the same. */
  synonyms?: readonly (readonly string[])[];
}

export interface FoundNote {
  id: number;
  path: string;
  title: string;
  mtimeNs: number;
  image: string | null;
}

export interface NoteMatches {
  notes: FoundNote[];
  query: NoteQuery;
  /** Headings that the words are under. */
  headings: string[];
  /** What each word may look like in a note, to find and mark it there. */
  words: string[][];
}

/** The index splits words at signs, so these are the parts it knows. */
const partsOf = (text: string) => text.match(/[\p{L}\p{N}\p{M}]+/gu) ?? [];

/** Words of the Vault with the same stem, such as `cafe` for `cafes`. */
function otherForms(db: Database.Database, word: string): string[] {
  const own = foldText(word);
  const stem = wordStem(own);
  if (!/^[a-z]{4,}$/.test(own)) return [];
  const start = stem.slice(0, Math.max(3, stem.length - 1));
  // Words of notes and of PDFs.
  const terms = ["fts_words", "fts_pdf_words"].flatMap(
    (table) =>
      db
        .prepare(
          `SELECT term FROM ${table} WHERE term >= ? AND term < ? LIMIT 3000`,
        )
        .pluck()
        .all(start, `${start}\u{10FFFF}`) as string[],
  );
  return [...new Set(terms)].filter(
    (term) => !term.startsWith(own) && wordStem(term) === stem,
  );
}

interface Word {
  clause: Extract<QueryClause, { kind: "text" }>;
  /** The word as written, its other forms and its synonyms. */
  forms: string[];
  match: string;
}

function wordOf(
  db: Database.Database,
  clause: Word["clause"],
  synonyms: NonNullable<NoteSearchOptions["synonyms"]>,
): Word {
  const own = foldText(clause.value).trim();
  const same = synonyms
    .filter((group) => group.some((item) => foldText(item).trim() === own))
    .flat()
    .filter((item) => foldText(item).trim() !== own);
  const single = !clause.phrase && partsOf(clause.value).length === 1;
  const forms = single ? otherForms(db, clause.value) : [];
  return {
    clause,
    forms: [clause.value, ...forms, ...same],
    match: [
      indexQuery(clause.value, clause.phrase),
      ...[...forms, ...same].map((item) => indexQuery(item, true)),
    ].join(" OR "),
  };
}

export const like = (text: string) =>
  `%${text.replace(/[\\%_]/g, (sign) => `\\${sign}`)}%`;

/** Turns one part of a query into SQL over `files f`. */
export function clauseSql(
  db: Database.Database,
  clause: QueryClause,
  words: ReadonlyMap<QueryClause, Word>,
  self: string | undefined,
): { sql: string; values: unknown[] } {
  switch (clause.kind) {
    case "text": {
      const pattern = like(clause.value);
      return {
        // A word can also be in the name, the folder or a tag.
        sql: `(f.id IN (SELECT rowid FROM fts_notes WHERE fts_notes MATCH ?)
          OR f.path LIKE ? ESCAPE '\\' OR f.title LIKE ? ESCAPE '\\'
          OR EXISTS (SELECT 1 FROM tags t WHERE t.file_path = f.path AND t.tag LIKE ? ESCAPE '\\'))`,
        values: [words.get(clause)?.match, pattern, pattern, pattern],
      };
    }
    case "tag":
      return {
        sql: "EXISTS (SELECT 1 FROM tags t WHERE t.file_path = f.path AND (fold(t.tag) = fold(?) OR substr(fold(t.tag), 1, length(fold(?)) + 1) = fold(?) || '/'))",
        values: [clause.value, clause.value, clause.value],
      };
    case "folder": {
      const folder = clause.value.replace(/^\/|\/$/g, "");
      return folder
        ? {
            sql: "(substr(fold(f.path), 1, length(fold(?)) + 1) = fold(?) || '/' OR instr('/' || fold(COALESCE(f.parent_path, '')) || '/', '/' || fold(?) || '/') > 0)",
            values: [folder, folder, folder],
          }
        : { sql: "COALESCE(f.parent_path, '') = ''", values: [] };
    }
    case "name":
      return {
        sql: "(instr(fold(f.name), fold(?)) > 0 OR instr(fold(f.title), fold(?)) > 0)",
        values: [clause.value, clause.value],
      };
    case "heading":
      return {
        sql: "EXISTS (SELECT 1 FROM headings h WHERE h.file_path = f.path AND instr(fold(h.text), fold(?)) > 0)",
        values: [clause.value],
      };
    case "links-to":
    case "linked-from": {
      const targets = namedNotes(db, clause.value, self);
      const marks = targets.map(() => "?").join(", ") || "NULL";
      const bare = foldText(clause.value.replace(/\.md$/i, ""));
      return clause.kind === "links-to"
        ? {
            sql: `EXISTS (SELECT 1 FROM links l WHERE l.source_path = f.path
              AND (l.target_resolved_path IN (${marks})
                OR (l.target_resolved_path IS NULL AND fold(l.target_raw) = ?)))`,
            values: [...targets, bare],
          }
        : {
            sql: `EXISTS (SELECT 1 FROM links l WHERE l.target_resolved_path = f.path AND l.source_path IN (${marks}))`,
            values: targets,
          };
    }
    case "has":
      return {
        sql: {
          todo: "EXISTS (SELECT 1 FROM note_todos t WHERE t.path = f.path AND t.raw LIKE '%[ ]%')",
          done: "EXISTS (SELECT 1 FROM note_todos t WHERE t.path = f.path AND t.raw LIKE '%[x]%')",
          link: "EXISTS (SELECT 1 FROM links l WHERE l.source_path = f.path)",
          image: "f.image IS NOT NULL",
          tag: "EXISTS (SELECT 1 FROM tags t WHERE t.file_path = f.path)",
          property: "COALESCE(f.frontmatter_json, '{}') <> '{}'",
        }[clause.value],
        values: [],
      };
    case "prop":
      return {
        sql: "property_passes(f.frontmatter_json, ?, ?, ?)",
        values: [clause.name, clause.test, clause.value],
      };
    case "date": {
      const [from, to] = dateRange(clause.test, clause.value);
      return {
        sql: "(f.mtime_ns >= ? AND f.mtime_ns < ?)",
        values: [
          Number.isFinite(from) ? from * 1_000_000 : 0,
          Number.isFinite(to) ? to * 1_000_000 : Number.MAX_VALUE,
        ],
      };
    }
  }
}

/** Notes that a name in a link filter means: a path, a file name or a title. */
function namedNotes(
  db: Database.Database,
  name: string,
  self: string | undefined,
): string[] {
  if (name === "this") return self ? [self] : [];
  const wanted = foldText(name.replace(/\.md$/i, ""));
  return db
    .prepare(
      `SELECT path FROM files f WHERE ${visibleNotes("f.path")}
         AND (fold(f.path) IN (@md, @name) OR fold(f.name) IN (@md, @name) OR fold(f.title) = @name)
       LIMIT 200`,
    )
    .pluck()
    .all({ md: `${wanted}.md`, name: wanted }) as string[];
}

function addFunctions(db: Database.Database) {
  db.function("fold", { deterministic: true }, (text) =>
    foldText(String(text ?? "")),
  );
  db.function(
    "property_passes",
    { deterministic: true },
    (json, name, test, value) => {
      let properties: unknown;
      try {
        properties = JSON.parse(String(json ?? "{}"));
      } catch {
        properties = {};
      }
      return propertyPasses((properties ?? {}) as Record<string, unknown>, {
        name: String(name),
        test: String(test) as "=",
        value: String(value),
      })
        ? 1
        : 0;
    },
  );
}

/** Headings that the words of a query have to be under. */
const headingsIn = ({ groups }: NoteQuery): string[] =>
  groups.flatMap((group) =>
    group.length === 1 && group[0].kind === "heading" && !group[0].not
      ? [foldText(group[0].value)]
      : [],
  );

/** The text of a note with only the lines under some headings, others empty. */
export function textUnder(
  db: Database.Database,
  { id, path }: Pick<FoundNote, "id" | "path">,
  wanted: readonly string[],
): string {
  const text = db
    .prepare(
      "SELECT n.body, f.body_line AS bodyLine FROM files f JOIN note_texts n ON n.id = f.id WHERE f.id = ?",
    )
    .get(id) as { body: string; bodyLine: number } | undefined;
  if (!text) return "";
  const { body, bodyLine } = text;
  const headings = db
    .prepare(
      "SELECT line, level, text FROM headings WHERE file_path = ? ORDER BY line",
    )
    .all(path) as { line: number; level: number; text: string }[];
  const lines = body.split("\n");
  const inside = new Uint8Array(lines.length);
  headings.forEach(({ line, level, text }, at) => {
    const name = foldText(text);
    if (!wanted.some((word) => name.includes(word))) return;
    const end = headings
      .slice(at + 1)
      .find((next) => next.level <= level)?.line;
    inside.fill(
      1,
      line - 1 - bodyLine,
      end === undefined ? lines.length : end - 1 - bodyLine,
    );
  });
  return lines.map((line, at) => (inside[at] ? line : "")).join("\n");
}

interface ReadQuery {
  query: NoteQuery;
  /** All of these have to pass, each with any of its parts. */
  groups: QueryClause[][];
  words: ReadonlyMap<QueryClause, Word>;
}

/** Reads a query with the words of this Vault. */
export function readQuery(
  db: Database.Database,
  text: string,
  { any, synonyms = [] }: NoteSearchOptions,
): ReadQuery {
  const query = parseNoteQuery(text);
  // Signs are in no word, but a file name can have them.
  if (!query.groups.length && !query.sort)
    query.groups = [[{ kind: "name", not: false, value: text.trim() }]];
  addFunctions(db);
  const words = new Map<QueryClause, Word>(
    textClauses(query).map((clause) => [clause, wordOf(db, clause, synonyms)]),
  );
  let { groups } = query;
  if (any) {
    const plain = (group: QueryClause[]) =>
      group.every((clause) => clause.kind === "text" && !clause.not);
    groups = [
      ...groups.filter((group) => !plain(group)),
      ...(groups.some(plain) ? [groups.filter(plain).flat()] : []),
    ];
  }
  return { query, groups, words };
}

/** Notes that match a query, the best first unless it names another order. */
export function matchNotes(
  db: Database.Database,
  text: string,
  options: NoteSearchOptions = {},
): NoteMatches {
  const { archive, hidden = [], self } = options;
  const { query, groups, words } = readQuery(db, text, options);
  const wanted = [...words.values()].filter(({ clause }) => !clause.not);
  const values: unknown[] = [];
  const conditions = groups.map((group) => {
    const parts = group.map((clause) => {
      const { sql, values: own } = clauseSql(db, clause, words, self);
      values.push(...own);
      return clause.not ? `NOT ${sql}` : sql;
    });
    return `(${parts.join(" OR ")})`;
  });
  const ranking = wanted.map(({ match }) => `(${match})`).join(" OR ");
  const notes = db
    .prepare(
      `${ranking ? "WITH r AS MATERIALIZED (SELECT rowid AS id, bm25(fts_notes, 8.0, 1.0) AS score FROM fts_notes WHERE fts_notes MATCH ?)" : ""}
       SELECT f.id, f.path, f.title, f.mtime_ns AS mtimeNs, f.image,
              f.name, f.frontmatter_json AS properties
       FROM files f
       ${ranking ? "LEFT JOIN r ON r.id = f.id" : ""}
       WHERE f.path ${archive ? "" : "NOT "}LIKE 'Archive/%'
         AND ${visibleNotes("f.path")}${visibleFolders(hidden, "f.path")}
         ${conditions.map((condition) => `AND ${condition}`).join("\n")}
       ORDER BY ${ranking ? "fold(f.title) = ? DESC, r.score IS NULL, r.score," : ""} f.mtime_ns DESC, f.path`,
    )
    .all(
      ...(ranking ? [ranking] : []),
      ...values,
      ...(ranking
        ? [foldText(wanted.map(({ clause }) => clause.value).join(" "))]
        : []),
    ) as (FoundNote & { name: string; properties: string | null })[];
  if (query.sort) sortNotes(notes, query.sort);
  const headings = headingsIn(query);
  /** Words that a note has to hold, each with its other forms. */
  const needed = groups
    .filter((group) => group.every(({ kind, not }) => kind === "text" && !not))
    .map((group) => group.flatMap((clause) => words.get(clause)?.forms ?? []))
    .filter((forms) => forms.length);
  const found =
    headings.length && needed.length
      ? notes.filter((note) => {
          // The words have to be under the heading, not elsewhere in the note.
          const text = textUnder(db, note, headings);
          return needed.every((forms) => findTermLines(text, [forms], 1).total);
        })
      : notes;
  return {
    notes: found.map(({ id, path, title, mtimeNs, image }) => ({
      id,
      path,
      title,
      mtimeNs,
      image,
    })),
    query,
    headings,
    words: wanted.map(({ forms }) => forms),
  };
}

function sortNotes(
  notes: (FoundNote & { name: string; properties: string | null })[],
  { field, descending }: NonNullable<NoteQuery["sort"]>,
) {
  const direction = descending ? -1 : 1;
  const fieldOf = (note: (typeof notes)[number]): string => {
    if (field === "title") return note.title;
    if (field === "name") return note.name;
    try {
      const own = JSON.parse(note.properties ?? "{}")?.[field];
      return own === undefined || own === null ? "" : String(own);
    } catch {
      return "";
    }
  };
  if (["changed", "updated", "modified"].includes(field)) {
    notes.sort((a, b) => (a.mtimeNs - b.mtimeNs) * direction);
    return;
  }
  const values = new Map(notes.map((note) => [note, fieldOf(note)]));
  notes.sort((a, b) => {
    const left = values.get(a) ?? "";
    const right = values.get(b) ?? "";
    // Notes without a value come last in both directions.
    if (!left || !right) return left ? -1 : right ? 1 : 0;
    return (
      left.localeCompare(right, undefined, { numeric: true }) * direction ||
      a.title.localeCompare(b.title)
    );
  });
}

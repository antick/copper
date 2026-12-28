import type Database from "better-sqlite3";
import {
  type FoundLines,
  findTermLines,
  linePassage,
  type SearchOptions,
  searchExpression,
} from "../../shared/find-lines";
import type { QueryClause } from "../../shared/note-query";
import type { Passage } from "../../shared/passage-search";
import { SEARCH_LIMIT } from "../../shared/search-limit";
import { LIBRARY_ITEM_TYPE } from "./library/library";
import {
  clauseSql,
  like,
  type NoteSearchOptions,
  readQuery,
} from "./note-search";
import type { PassageHit } from "./passage-search";
import { scanTexts } from "./scan-texts";
import { visibleFolders, visibleNotes } from "./visible-notes";

interface PdfRow {
  id: number;
  path: string;
  title: string;
  mtimeNs: number;
}
interface PageRow {
  id: number;
  file: number;
  page: number;
}

/** An expression reads all the text there is, so only so much of it. */
const EXPRESSION_LETTERS = 20_000_000;
const EXACT_PAGES = 5_000;

const place = (archive: boolean, hidden: readonly string[]) =>
  `f.path ${archive ? "" : "NOT "}LIKE 'Archive/%'
   AND ${visibleNotes("f.path")}${visibleFolders(hidden, "f.path")}`;

/**
 * A filter over `pdf_files f`. Tags and properties of a PDF are those of its
 * companion note. What only notes have is never true for a PDF.
 */
function filterSql(db: Database.Database, clause: QueryClause) {
  const filter = () => clauseSql(db, clause, new Map(), undefined);
  if (["folder", "name", "date"].includes(clause.kind)) return filter();
  if (clause.kind !== "tag" && clause.kind !== "prop")
    return { sql: "0", values: [] };
  const { sql, values } = filter();
  return {
    // `IFNULL`, because one note without a source would make NOT IN unknown.
    sql: `f.path IN (
      SELECT IFNULL(json_extract(f.frontmatter_json, '$.source'), '') FROM files f
      WHERE json_valid(f.frontmatter_json)
        AND json_extract(f.frontmatter_json, '$.type') = '${LIBRARY_ITEM_TYPE}'
        AND ${sql})`,
    values,
  };
}

function hit(
  row: PdfRow,
  passages: Passage[],
  total: number,
): PassageHit & { kind: "pdf" } {
  return {
    path: row.path,
    title: row.title,
    kind: "pdf",
    snippet: passages[0]?.text ?? "",
    tags: [],
    mtimeNs: row.mtimeNs,
    passages,
    total,
  };
}

/**
 * A page without the line ends that were added after its sentences. Such an
 * end can also stand after "Fig." or "Dr.".
 */
const wholePage = (body: string) =>
  body.replace(/([。！？])\n/g, "$1").replaceAll("\n", " ");

/** The line of a page that says most of the search. */
function pagePassage(
  body: string,
  page: number,
  { matches: [first] }: FoundLines,
): Passage | undefined {
  if (!first) return undefined;
  return {
    page,
    ...linePassage(body.split("\n")[first.line] ?? "", first.from, first.to),
  };
}

/**
 * PDFs that match a query, the best first. One page has to say all of the
 * words. A PDF can also match by its name, like one that can't be read.
 */
export function matchPdfs(
  db: Database.Database,
  text: string,
  options: NoteSearchOptions,
  limit: number,
  path = "",
): PassageHit[] {
  const { groups, words } = readQuery(db, text, options);
  const wanted = [...words.values()].filter(({ clause }) => !clause.not);
  if (!wanted.length) return [];
  /** Conditions for a page, or for a PDF without looking at its pages. */
  const conditions = (pages: boolean) => {
    const values: unknown[] = [];
    const sql = groups.map((group) => {
      const parts = group.map((clause) => {
        if (clause.kind !== "text") {
          const { sql, values: own } = filterSql(db, clause);
          values.push(...own);
          return clause.not ? `NOT ${sql}` : sql;
        }
        const match = words.get(clause)?.match;
        const named = "f.path LIKE ? ESCAPE '\\'";
        if (clause.not) {
          values.push(match, like(clause.value));
          return `NOT (f.id IN (SELECT file_id FROM pdf_pages WHERE id IN
            (SELECT rowid FROM fts_pdf_pages WHERE fts_pdf_pages MATCH ?)) OR ${named})`;
        }
        if (pages) values.push(match);
        values.push(like(clause.value));
        return pages
          ? `(p.id IN (SELECT rowid FROM fts_pdf_pages WHERE fts_pdf_pages MATCH ?) OR ${named})`
          : named;
      });
      return `(${parts.join(" OR ")})`;
    });
    return {
      sql: sql.map((part) => `AND ${part}`).join("\n"),
      values,
    };
  };
  const where = `${place(options.archive === true, options.hidden ?? [])}
    AND (? = '' OR f.path = ?)`;
  const inPages = conditions(true);
  const found = db
    .prepare(
      `WITH r AS MATERIALIZED (
         SELECT rowid AS id, bm25(fts_pdf_pages) AS score
         FROM fts_pdf_pages WHERE fts_pdf_pages MATCH ?)
       SELECT p.id, p.file_id AS file, p.page FROM r
       JOIN pdf_pages p ON p.id = r.id JOIN pdf_files f ON f.id = p.file_id
       WHERE ${where} ${inPages.sql}
       ORDER BY r.score, p.id`,
    )
    .all(
      wanted.map(({ match }) => `(${match})`).join(" OR "),
      path,
      path,
      ...inPages.values,
    ) as PageRow[];
  const pages = new Map<number, PageRow[]>();
  for (const row of found) {
    const own = pages.get(row.file);
    if (own) own.push(row);
    else pages.set(row.file, [row]);
  }
  const named = conditions(false);
  const byName = db
    .prepare(
      `SELECT f.id FROM pdf_files f WHERE ${where} ${named.sql}
       ORDER BY f.mtime_ns DESC, f.path LIMIT ${SEARCH_LIMIT}`,
    )
    .pluck()
    .all(path, path, ...named.values) as number[];
  const file = db.prepare(
    "SELECT id, path, title, mtime_ns AS mtimeNs FROM pdf_files WHERE id = ?",
  );
  const body = db.prepare("SELECT body FROM pdf_pages WHERE id = ?").pluck();
  const forms = wanted.map((word) => word.forms);
  return [...new Set([...pages.keys(), ...byName])]
    .slice(0, SEARCH_LIMIT)
    .map((id) => {
      const own = (pages.get(id) ?? []).sort((a, b) => a.page - b.page);
      const passages = own.slice(0, limit).flatMap((row) => {
        const text = String(body.get(row.id));
        const whole = wholePage(text);
        const inLines = (lines: string) =>
          pagePassage(lines, row.page, findTermLines(lines, forms, 1));
        return (
          inLines(text) ??
          inLines(whole) ?? {
            // The index knows the page, so its start is better than nothing.
            page: row.page,
            ...linePassage(whole, 0, 0),
          }
        );
      });
      return hit(file.get(id) as PdfRow, passages, own.length);
    });
}

/** Pages that match exactly. `onLeftOut` hears when some PDFs were not read. */
export async function exactPdfs(
  db: Database.Database,
  query: string,
  options: SearchOptions,
  {
    archive,
    hidden,
    path,
  }: { archive: boolean; hidden: readonly string[]; path: string },
  limit: number,
  onLeftOut: () => void = () => undefined,
): Promise<PassageHit[]> {
  const expression = searchExpression(query, options);
  const where = `${place(archive, hidden)} AND (@path = '' OR f.path = @path)`;
  const files = db
    .prepare(
      `SELECT f.id, f.path, f.title, f.mtime_ns AS mtimeNs FROM pdf_files f
       WHERE ${where} ORDER BY f.mtime_ns DESC, f.path`,
    )
    .all({ path }) as PdfRow[];
  const pages: (PageRow & { body: string })[] = [];
  let letters = 0;
  // SQLite only folds ASCII letters, so others are left to the expression.
  const known = !options.pattern && /^\p{ASCII}+$/u.test(query);
  // Words can stand on both sides of an added line end.
  const searched = /\s/.test(query.trim())
    ? "replace(p.body, char(10), ' ')"
    : "p.body";
  const rows = db
    .prepare(
      `SELECT p.id, p.file_id AS file, p.page, p.body
       FROM pdf_pages p JOIN pdf_files f ON f.id = p.file_id
       WHERE ${where} ${known ? `AND ${searched} LIKE @like ESCAPE '\\'` : ""}
       ORDER BY f.mtime_ns DESC, p.file_id, p.page
       ${known ? `LIMIT ${EXACT_PAGES + 1}` : ""}`,
    )
    .iterate({
      path,
      ...(known ? { like: like(query.trim()) } : {}),
    }) as Iterable<(typeof pages)[number]>;
  for (const row of rows) {
    letters += row.body.length;
    if (
      letters > EXPRESSION_LETTERS ||
      (known && pages.length === EXACT_PAGES)
    ) {
      onLeftOut();
      break;
    }
    pages.push(row);
  }
  let found: FoundLines[];
  try {
    found = await scanTexts(
      expression,
      [...pages.map(({ body }) => body), ...files.map(({ title }) => title)],
      1,
    );
  } catch {
    // The notes were quick enough, so their results still show.
    onLeftOut();
    return [];
  }
  // A match can also go over an added line end. A page is a very long line for
  // some expressions, so this comes second and can take too long.
  const rest = pages.flatMap(({ body }, index) =>
    found[index].total || !body.includes("\n")
      ? []
      : [{ index, body: wholePage(body) }],
  );
  try {
    const more = await scanTexts(
      expression,
      rest.map(({ body }) => body),
      1,
    );
    rest.forEach(({ index, body }, at) => {
      if (!more[at].total) return;
      found[index] = more[at];
      pages[index].body = body;
    });
  } catch {
    onLeftOut();
  }
  const byFile = new Map<number, Passage[]>();
  pages.forEach(({ file, page, body }, index) => {
    const one = pagePassage(body, page, found[index]);
    if (one) byFile.set(file, [...(byFile.get(file) ?? []), one]);
  });
  return files
    .flatMap((row, index) => {
      const own = byFile.get(row.id) ?? [];
      return own.length || found[pages.length + index].total
        ? [hit(row, own.slice(0, limit), own.length)]
        : [];
    })
    .slice(0, SEARCH_LIMIT);
}

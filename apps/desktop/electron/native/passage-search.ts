import {
  type FoundLines,
  findTermLines,
  foldText,
  isExact,
  lineExcerpt,
  searchExpression,
} from "../../shared/find-lines";
import {
  PASSAGES,
  type Passage,
  type PassageOptions,
} from "../../shared/passage-search";
import { SEARCH_LIMIT } from "../../shared/search-limit";
import { searchTerms } from "../../shared/search-terms";
import { CopperError } from "./errors";
import type { BoardText } from "./index/board-index";
import { openIndex } from "./index/db";
import { scanTexts } from "./scan-texts";
import {
  type SearchHit,
  searchNotes,
  visibleFolders,
  visibleNotes,
} from "./search";

export interface PassageHit extends SearchHit {
  kind: "note" | "board";
  passages: Passage[];
  /** Lines with a match, also those that are not in `passages`. */
  total: number;
}

interface NoteRow {
  path: string;
  title: string;
  body: string;
  bodyLine: number;
  mtimeNs: number;
}
interface BoardRow {
  path: string;
  title: string;
  mtimeNs: number;
  texts: BoardText[];
}
type Db = ReturnType<typeof openIndex>;

const archived = (on: boolean) => `path ${on ? "" : "NOT "}LIKE 'Archive/%'`;

function passage(line: string, from: number, to: number) {
  return {
    ...lineExcerpt(line, from, to),
    match: line.slice(from, to),
    column: from,
  };
}

function notePassages(db: Db, note: NoteRow, found: FoundLines): Passage[] {
  if (!found.matches.length) return [];
  const lines = note.body.split("\n");
  const headings = db
    .prepare(
      "SELECT line, text FROM headings WHERE file_path = ? ORDER BY line",
    )
    .all(note.path) as { line: number; text: string }[];
  return found.matches.map(({ line: at, from, to }) => {
    const line = at + note.bodyLine + 1;
    const heading = headings.filter((item) => item.line < line).at(-1)?.text;
    return {
      line,
      ...(heading && heading !== note.title ? { heading } : {}),
      ...passage((lines[at] ?? "").replace(/\r$/, ""), from, to),
    };
  });
}

const tagsOf = (db: Db, path: string) =>
  (
    db
      .prepare("SELECT DISTINCT tag FROM tags WHERE file_path = ?")
      .all(path) as {
      tag: string;
    }[]
  ).map(({ tag }) => tag);

const NOTE_COLUMNS = `f.path, f.title, n.body, f.body_line AS bodyLine,
  f.mtime_ns AS mtimeNs FROM files f JOIN fts_notes n ON n.path = f.path`;

function boardRows(db: Db, archive: boolean, hidden: readonly string[]) {
  return (
    db
      .prepare(
        `SELECT path, title, texts, mtime_ns AS mtimeNs FROM boards
         WHERE ${archived(archive)}${visibleFolders(hidden)}
         ORDER BY mtime_ns DESC`,
      )
      .all() as (Omit<BoardRow, "texts"> & { texts: string })[]
  ).map((row): BoardRow => ({ ...row, texts: JSON.parse(row.texts) }));
}

/** Card text without line breaks, so that a card is one line. */
const cardLine = ({ text }: BoardText) => text.replace(/\s+/g, " ").trim();

function boardHit(board: BoardRow, found: Passage[]): PassageHit {
  return {
    path: board.path,
    title: board.title,
    kind: "board",
    snippet: "",
    tags: [],
    mtimeNs: board.mtimeNs,
    passages: found.slice(0, PASSAGES),
    total: found.length,
  };
}

/** Notes and boards with some words, best ones first. */
function searchWords(
  dbPath: string,
  query: string,
  archive: boolean,
  hidden: readonly string[],
): PassageHit[] {
  const hits = searchNotes(dbPath, query, archive, hidden);
  const terms = searchTerms(query);
  const db = openIndex(dbPath);
  try {
    const read = db.prepare(`SELECT ${NOTE_COLUMNS} WHERE f.path = ?`);
    const notes = hits.map((hit): PassageHit => {
      const note = read.get(hit.path) as NoteRow | undefined;
      const found =
        note && terms.length
          ? findTermLines(note.body, terms, PASSAGES)
          : { matches: [], total: 0 };
      return {
        ...hit,
        kind: "note",
        passages: note ? notePassages(db, note, found) : [],
        total: found.total,
      };
    });
    if (!terms.length) return notes;
    const folded = terms.map(foldText);
    const boards = boardRows(db, archive, hidden).flatMap((board) => {
      const found = board.texts.flatMap((item): Passage[] => {
        const line = cardLine(item);
        const { matches } = findTermLines(line, terms, 1);
        // One card has to say all of it.
        const text = foldText(line);
        return matches.length && folded.every((term) => text.includes(term))
          ? [
              {
                item: item.id,
                heading: item.kind,
                ...passage(line, matches[0].from, matches[0].to),
              },
            ]
          : [];
      });
      const named = folded.every((term) =>
        foldText(board.title).includes(term),
      );
      return found.length || named ? [boardHit(board, found)] : [];
    });
    return [...notes, ...boards.slice(0, SEARCH_LIMIT)];
  } finally {
    db.close();
  }
}

/** Every line that matches exactly. The texts are read in a worker. */
async function searchExact(
  dbPath: string,
  query: string,
  { archive = false, ...options }: PassageOptions,
  hidden: readonly string[],
): Promise<PassageHit[]> {
  let expression: RegExp;
  try {
    expression = searchExpression(query, options);
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message : String(cause);
    // The message starts with the whole expression.
    throw CopperError.invalid(
      `This expression is not complete: ${reason.split(": ").at(-1)}`,
    );
  }
  const db = openIndex(dbPath);
  try {
    const notes = db
      .prepare(
        `SELECT ${NOTE_COLUMNS}
         WHERE f.${archived(archive)} AND ${visibleNotes("f.path")}${visibleFolders(hidden, "f.path")}
         ORDER BY f.mtime_ns DESC`,
      )
      .all() as NoteRow[];
    const boards = boardRows(db, archive, hidden);
    const found = await scanTexts(
      expression,
      [
        ...notes.map(({ body }) => body),
        ...boards.map(({ texts }) => texts.map(cardLine).join("\n")),
        // Names count too, each as a text of its own.
        ...[...notes, ...boards].map(({ title }) => title),
      ],
      SEARCH_LIMIT,
    );
    const named = (index: number) =>
      found[notes.length + boards.length + index].total > 0;
    const noteHits = notes.flatMap((note, index): PassageHit[] => {
      const { matches, total } = found[index];
      if (!total && !named(index)) return [];
      return [
        {
          path: note.path,
          title: note.title,
          kind: "note",
          snippet: note.body.slice(0, 140),
          tags: tagsOf(db, note.path),
          mtimeNs: note.mtimeNs,
          passages: notePassages(db, note, {
            matches: matches.slice(0, PASSAGES),
            total,
          }),
          total,
        },
      ];
    });
    const boardHits = boards.flatMap((board, index) => {
      const { matches } = found[notes.length + index];
      if (!matches.length && !named(notes.length + index)) return [];
      return [
        boardHit(
          board,
          matches.map(({ line, from, to }) => ({
            item: board.texts[line].id,
            heading: board.texts[line].kind,
            ...passage(cardLine(board.texts[line]), from, to),
          })),
        ),
      ];
    });
    return [
      ...noteHits.slice(0, SEARCH_LIMIT),
      ...boardHits.slice(0, SEARCH_LIMIT),
    ];
  } finally {
    db.close();
  }
}

export async function searchPassages(
  dbPath: string,
  query: string,
  options: PassageOptions = {},
  hidden: readonly string[] = [],
): Promise<PassageHit[]> {
  if (!query.trim()) return [];
  return isExact(options)
    ? searchExact(dbPath, query, options, hidden)
    : searchWords(dbPath, query, options.archive ?? false, hidden);
}

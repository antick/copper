import {
  type FoundLines,
  findTermLines,
  foldText,
  isExact,
  lineExcerpt,
  searchExpression,
} from "../../shared/find-lines";
import type { NoteQuery } from "../../shared/note-query";
import {
  ALL_PASSAGES,
  PASSAGES,
  type Passage,
  type PassageOptions,
} from "../../shared/passage-search";
import { SEARCH_LIMIT } from "../../shared/search-limit";
import { CopperError } from "./errors";
import type { BoardText } from "./index/board-index";
import { openIndex } from "./index/db";
import { matchNotes, type NoteSearchOptions } from "./note-search";
import { scanTexts } from "./scan-texts";
import { type SearchHit, tagsOf } from "./search";
import { visibleFolders, visibleNotes } from "./visible-notes";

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

const NOTE_COLUMNS = `f.path, f.title, n.body, f.body_line AS bodyLine,
  f.mtime_ns AS mtimeNs FROM files f JOIN note_texts n ON n.id = f.id`;

function boardRows(
  db: Db,
  archive: boolean,
  hidden: readonly string[],
  path = "",
) {
  return (
    db
      .prepare(
        `SELECT path, title, texts, mtime_ns AS mtimeNs FROM boards
         WHERE ${archived(archive)}${visibleFolders(hidden)}
           AND (@path = '' OR path = @path)
         ORDER BY mtime_ns DESC`,
      )
      .all({ path }) as (Omit<BoardRow, "texts"> & { texts: string })[]
  ).map((row): BoardRow => ({ ...row, texts: JSON.parse(row.texts) }));
}

/** Card text without line breaks, so that a card is one line. */
const cardLine = ({ text }: BoardText) => text.replace(/\s+/g, " ").trim();

function boardHit(
  board: BoardRow,
  found: Passage[],
  limit: number,
  total = found.length,
): PassageHit {
  return {
    path: board.path,
    title: board.title,
    kind: "board",
    snippet: "",
    tags: [],
    mtimeNs: board.mtimeNs,
    passages: found.slice(0, limit),
    total,
  };
}

/** Leaves only the lines in sections whose heading matches, others empty. */
function inSections(db: Db, note: NoteRow, wanted: readonly string[]): string {
  if (!wanted.length) return note.body;
  const headings = db
    .prepare(
      "SELECT line, level, text FROM headings WHERE file_path = ? ORDER BY line",
    )
    .all(note.path) as { line: number; level: number; text: string }[];
  const lines = note.body.split("\n");
  const inside = new Uint8Array(lines.length);
  headings.forEach(({ line, level, text }, at) => {
    const name = foldText(text);
    if (!wanted.some((word) => name.includes(word))) return;
    const end = headings
      .slice(at + 1)
      .find((next) => next.level <= level)?.line;
    inside.fill(
      1,
      line - 1 - note.bodyLine,
      end === undefined ? lines.length : end - 1 - note.bodyLine,
    );
  });
  return lines.map((line, at) => (inside[at] ? line : "")).join("\n");
}

/** Whether the filters of a query leave a board in. Its words come later. */
function boardPasses(query: NoteQuery, board: BoardRow): boolean {
  return query.groups.every((group) =>
    group.some((clause) => {
      if (clause.kind === "text")
        return (
          !clause.not ||
          !foldText(board.texts.map(cardLine).join(" ")).includes(
            foldText(clause.value),
          )
        );
      const says =
        clause.kind === "folder"
          ? foldText(`${board.path}/`).startsWith(
              foldText(`${clause.value.replace(/^\/|\/$/g, "")}/`),
            )
          : clause.kind === "name" &&
            foldText(board.path).includes(foldText(clause.value));
      return clause.not ? !says : says;
    }),
  );
}

/** Notes and boards that match a query, best ones first. */
function searchWords(
  dbPath: string,
  query: string,
  { archive = false, path, any }: PassageOptions,
  options: NoteSearchOptions,
): PassageHit[] {
  const limit = path ? ALL_PASSAGES : PASSAGES;
  const { hidden = [] } = options;
  const db = openIndex(dbPath);
  try {
    const found = matchNotes(db, query, { ...options, archive, any });
    const { words } = found;
    const sections = found.query.groups.flatMap((group) =>
      group.length === 1 && group[0].kind === "heading" && !group[0].not
        ? [foldText(group[0].value)]
        : [],
    );
    const read = db.prepare(`SELECT ${NOTE_COLUMNS} WHERE f.path = ?`);
    const notes: PassageHit[] = [];
    for (const { id: _, image, ...note } of found.notes) {
      if (notes.length === SEARCH_LIMIT) break;
      if (path && note.path !== path) continue;
      const row = read.get(note.path) as NoteRow | undefined;
      if (!row) continue;
      const lines = words.length
        ? findTermLines(inSections(db, row, sections), words, limit)
        : { matches: [], total: 0 };
      // The words have to be under the heading, not elsewhere in the note.
      if (sections.length && words.length && !lines.total) continue;
      const passages = notePassages(db, row, lines);
      notes.push({
        ...note,
        kind: "note",
        snippet: passages[0]?.text ?? row.body.slice(0, 140),
        tags: tagsOf(db, note.path),
        ...(image ? { image } : {}),
        passages,
        total: lines.total,
      });
    }
    if (!words.length) return notes;
    const has = (text: string) => {
      const folded = foldText(text);
      const says = (forms: readonly string[]) =>
        forms.some((form) => folded.includes(foldText(form)));
      return any ? words.some(says) : words.every(says);
    };
    const boards = boardRows(db, archive, hidden, path).flatMap((board) => {
      if (!boardPasses(found.query, board)) return [];
      const cards = board.texts.flatMap((item): Passage[] => {
        const line = cardLine(item);
        const { matches } = findTermLines(line, words, 1);
        // One card has to say all of it.
        return matches.length && has(line)
          ? [
              {
                item: item.id,
                heading: item.kind,
                ...passage(line, matches[0].from, matches[0].to),
              },
            ]
          : [];
      });
      return cards.length || has(board.title)
        ? [boardHit(board, cards, limit)]
        : [];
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
  { archive = false, path = "", ...options }: PassageOptions,
  hidden: readonly string[],
): Promise<PassageHit[]> {
  const limit = path ? ALL_PASSAGES : PASSAGES;
  let expression: RegExp;
  try {
    expression = searchExpression(query, options);
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message : String(cause);
    // The message starts with the whole expression.
    throw CopperError.invalid(
      `This expression is not valid: ${reason.split(": ").at(-1)}`,
    );
  }
  const db = openIndex(dbPath);
  try {
    const notes = db
      .prepare(
        `SELECT ${NOTE_COLUMNS}
         WHERE f.${archived(archive)} AND ${visibleNotes("f.path")}${visibleFolders(hidden, "f.path")}
           AND (@path = '' OR f.path = @path)
         ORDER BY f.mtime_ns DESC`,
      )
      .all({ path }) as NoteRow[];
    const boards = boardRows(db, archive, hidden, path);
    const found = await scanTexts(
      expression,
      [
        ...notes.map(({ body }) => body),
        ...boards.map(({ texts }) => texts.map(cardLine).join("\n")),
        // Names count too, each as a text of its own.
        ...[...notes, ...boards].map(({ title }) => title),
      ],
      limit,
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
            matches,
            total,
          }),
          total,
        },
      ];
    });
    const boardHits = boards.flatMap((board, index) => {
      const { matches, total } = found[notes.length + index];
      if (!matches.length && !named(notes.length + index)) return [];
      return [
        boardHit(
          board,
          matches.map(({ line, from, to }) => ({
            item: board.texts[line].id,
            heading: board.texts[line].kind,
            ...passage(cardLine(board.texts[line]), from, to),
          })),
          limit,
          total,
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
  search: NoteSearchOptions = {},
): Promise<PassageHit[]> {
  if (!query.trim()) return [];
  return isExact(options)
    ? searchExact(dbPath, query, options, search.hidden ?? [])
    : searchWords(dbPath, query, options, search);
}

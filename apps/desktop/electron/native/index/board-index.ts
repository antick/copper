import fs from "node:fs";
import path from "node:path";
import type Database from "better-sqlite3";
import { MAX_SUPPORTED_FILE_SIZE } from "../constants";

export const isBoardPath = (file: string) => /\.canvas$/i.test(file);

export interface BoardText {
  id: string;
  kind: string;
  text: string;
}

/** What is written on a board, and the files and notes its cards show. */
export function boardContents(source: string): {
  texts: BoardText[];
  files: string[];
  links: string[];
} {
  const board = JSON.parse(source || "{}") as {
    nodes?: Record<string, unknown>[];
    edges?: Record<string, unknown>[];
  };
  const texts: BoardText[] = [];
  const files: string[] = [];
  const links: string[] = [];
  const add = (id: unknown, kind: string, text: unknown) => {
    if (typeof text !== "string" || !text.trim()) return;
    texts.push({ id: String(id), kind, text });
    for (const [, inner] of text.matchAll(/\[\[([^[\]\n]+)\]\]/g))
      links.push(inner);
  };
  for (const node of Array.isArray(board.nodes) ? board.nodes : []) {
    if (node?.type === "text") add(node.id, "Card", node.text);
    else if (node?.type === "group") add(node.id, "Group", node.label);
    else if (node?.type === "link") add(node.id, "Link", node.url);
    else if (node?.type === "file" && typeof node.file === "string")
      files.push(node.file);
  }
  for (const edge of Array.isArray(board.edges) ? board.edges : [])
    add(edge?.id, "Arrow", edge?.label);
  return { texts, files, links };
}

export function deleteBoard(db: Database.Database, relative: string) {
  db.prepare("DELETE FROM boards WHERE path = ?").run(relative);
  db.prepare("DELETE FROM board_links WHERE source_path = ?").run(relative);
}

/** Keeps the words and links of a board. A damaged board has none. */
export function writeBoardIndex(
  db: Database.Database,
  absolute: string,
  relative: string,
) {
  deleteBoard(db, relative);
  let meta: fs.Stats;
  let contents = { texts: [], files: [], links: [] } as ReturnType<
    typeof boardContents
  >;
  try {
    meta = fs.statSync(absolute);
    if (meta.size <= MAX_SUPPORTED_FILE_SIZE)
      contents = boardContents(fs.readFileSync(absolute, "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
    meta = fs.statSync(absolute);
  }
  db.prepare(
    "INSERT INTO boards (path, title, texts, mtime_ns, size_bytes) VALUES (?, ?, ?, ?, ?)",
  ).run(
    relative,
    path.parse(relative).name,
    JSON.stringify(contents.texts),
    Math.trunc(meta.mtimeMs * 1_000_000),
    meta.size,
  );
  const link = db.prepare(
    "INSERT INTO board_links (source_path, target, is_file) VALUES (?, ?, ?)",
  );
  for (const file of contents.files) link.run(relative, file, 1);
  for (const target of contents.links) link.run(relative, target, 0);
}

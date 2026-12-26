import type { LinkMap, MapNode } from "../../shared/link-map";
import { isHiddenPath } from "../../src/lib/copper/attachment-folder";
import { openIndex } from "./index/db";
import { createLinkResolver } from "./index/indexer";
import { visibleNotes } from "./visible-notes";

/** Every note and board with the links between them, each pair once. */
export function linkMap(
  dbPath: string,
  hidden: readonly string[] = [],
  templates = "",
): LinkMap {
  const db = openIndex(dbPath);
  try {
    const left = (path: string) =>
      path.startsWith("Archive/") ||
      isHiddenPath(path, hidden) ||
      (templates !== "" && path.startsWith(`${templates}/`));
    const files = db
      .prepare(`SELECT path, title FROM files WHERE ${visibleNotes()}`)
      .all() as { path: string; title: string }[];
    const boards = db.prepare("SELECT path, title FROM boards").all() as {
      path: string;
      title: string;
    }[];
    const nodes: MapNode[] = [
      ...files.map((file) => ({ ...file, kind: "note" as const })),
      ...boards.map((board) => ({ ...board, kind: "board" as const })),
    ].filter(({ path }) => !left(path));
    const index = new Map(nodes.map(({ path }, at) => [path, at]));
    const links: [number, number][] = [];
    const seen = new Set<string>();
    const add = (from: string, to: string | null | undefined) => {
      const a = index.get(from);
      const b = to ? index.get(to) : undefined;
      if (a === undefined || b === undefined || a === b) return;
      const key = a < b ? `${a} ${b}` : `${b} ${a}`;
      if (seen.has(key)) return;
      seen.add(key);
      links.push([a, b]);
    };
    for (const { source, target } of db
      .prepare(
        "SELECT source_path AS source, target_resolved_path AS target FROM links WHERE target_resolved_path IS NOT NULL",
      )
      .iterate() as Iterable<{ source: string; target: string }>)
      add(source, target);
    const resolve = createLinkResolver(files);
    for (const link of db
      .prepare(
        "SELECT source_path AS source, target, is_file AS file FROM board_links",
      )
      .iterate() as Iterable<{ source: string; target: string; file: number }>)
      add(link.source, link.file ? link.target : resolve(link.target));
    return { nodes, links };
  } finally {
    db.close();
  }
}

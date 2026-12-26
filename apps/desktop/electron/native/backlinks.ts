import path from "node:path";
import { JOURNAL_DIR } from "../../shared/journal";
import { openIndex } from "./index/db";

export interface Backlink {
  sourcePath: string;
  targetRaw: string;
  line?: number;
  column?: number;
  citation?: string;
  section?: string;
  excerpt?: string;
  targetHeading?: string;
}

export function backlinksFor(dbPath: string, filePath: string): Backlink[] {
  const db = openIndex(dbPath);
  try {
    const stem = path.parse(filePath).name || filePath;
    return db
      .prepare(
        // Journal entries are not notes: opening one from Notes would show
        // the raw entry file, so they are not listed as backlinks.
        `SELECT source_path as sourcePath, target_raw as targetRaw, source_line as line, source_column as "column", citation, section, excerpt, target_heading as targetHeading FROM links
         WHERE (target_resolved_path = ?
            OR (target_resolved_path IS NULL AND target_raw IN (?, ?)))
           AND source_path NOT GLOB ? ORDER BY source_path, source_line, source_column`,
      )
      .all(filePath, filePath, stem, `${JOURNAL_DIR}/*`) as Backlink[];
  } finally {
    db.close();
  }
}

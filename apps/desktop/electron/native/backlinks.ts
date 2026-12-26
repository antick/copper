import path from "node:path";
import { JOURNAL_DIR } from "../../shared/journal";
import { openIndex } from "./index/db";

export interface Backlink {
  sourcePath: string;
  targetRaw: string;
  line?: number;
  section?: string;
  excerpt?: string;
  targetHeading?: string;
}

export function backlinksFor(dbPath: string, filePath: string): Backlink[] {
  const db = openIndex(dbPath);
  try {
    const stem = path.parse(filePath).name || filePath;
    const headingLike = `${stem}#%`;
    return db
      .prepare(
        // Journal entries are not notes: opening one from Notes would show
        // the raw entry file, so they are not listed as backlinks.
        `SELECT DISTINCT source_path as sourcePath, target_raw as targetRaw, source_line as line, section, excerpt, target_heading as targetHeading FROM links
         WHERE (target_resolved_path = ?
            OR target_raw = ?
            OR target_raw = ?
            OR target_raw LIKE ?)
           AND source_path NOT GLOB ?`,
      )
      .all(
        filePath,
        filePath,
        stem,
        headingLike,
        `${JOURNAL_DIR}/*`,
      ) as Backlink[];
  } finally {
    db.close();
  }
}

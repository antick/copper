import type Database from "better-sqlite3";

export const INDEX_SCHEMA_VERSION = 19;

export const INITIAL_SCHEMA = `
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS files (
  path TEXT PRIMARY KEY,
  parent_path TEXT,
  name TEXT NOT NULL,
  extension TEXT,
  size_bytes INTEGER NOT NULL,
  mtime_ns INTEGER NOT NULL,
  content_hash TEXT,
  title TEXT,
  frontmatter_json TEXT,
  image TEXT,
  indexed_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS headings (
  file_path TEXT NOT NULL,
  level INTEGER NOT NULL,
  text TEXT NOT NULL,
  slug TEXT,
  line INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS links (
  source_path TEXT NOT NULL,
  target_raw TEXT NOT NULL,
  source_line INTEGER,
  source_column INTEGER,
  citation TEXT,
  section TEXT,
  excerpt TEXT,
  target_heading TEXT,
  target_resolved_path TEXT
);

CREATE TABLE IF NOT EXISTS tags (
  file_path TEXT NOT NULL,
  tag TEXT NOT NULL
);

CREATE VIRTUAL TABLE IF NOT EXISTS fts_notes USING fts5(
  path UNINDEXED,
  title,
  body
);

CREATE TABLE IF NOT EXISTS tasks (
  path TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  id TEXT NOT NULL,
  status TEXT,
  priority TEXT,
  project_id TEXT,
  due TEXT,
  rank TEXT,
  title TEXT,
  created TEXT,
  updated TEXT
);

CREATE TABLE IF NOT EXISTS task_labels (
  path TEXT NOT NULL,
  label TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS task_links (
  kind TEXT NOT NULL,
  from_id TEXT NOT NULL,
  to_id TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS note_todos (
  path TEXT NOT NULL,
  line INTEGER NOT NULL,
  raw TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS note_todos_path ON note_todos (path);

CREATE TABLE IF NOT EXISTS journal_read_errors (
  path TEXT PRIMARY KEY,
  reason TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS journal_entries (
  path TEXT PRIMARY KEY,
  id TEXT NOT NULL,
  created TEXT NOT NULL,
  updated TEXT NOT NULL,
  pinned INTEGER NOT NULL DEFAULT 0,
  archived INTEGER NOT NULL DEFAULT 0,
  open_tasks INTEGER NOT NULL,
  done_tasks INTEGER NOT NULL,
  body TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS journal_entries_created ON journal_entries (created);

CREATE TABLE IF NOT EXISTS journal_tags (
  path TEXT NOT NULL,
  tag TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS journal_tags_path ON journal_tags (path);
`;

export function schemaVersion(db: Database.Database): number {
  return Number(db.pragma("user_version", { simple: true }));
}

export function applySchema(db: Database.Database): void {
  db.exec(INITIAL_SCHEMA);
  db.pragma("journal_mode = WAL");
  db.pragma(`user_version = ${INDEX_SCHEMA_VERSION}`);
}

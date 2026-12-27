import type Database from "better-sqlite3";

export const INDEX_SCHEMA_VERSION = 25;

export const INITIAL_SCHEMA = `
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS files (
  id INTEGER PRIMARY KEY,
  path TEXT NOT NULL UNIQUE,
  parent_path TEXT,
  name TEXT NOT NULL,
  extension TEXT,
  size_bytes INTEGER NOT NULL,
  mtime_ns INTEGER NOT NULL,
  content_hash TEXT,
  title TEXT,
  frontmatter_json TEXT,
  image TEXT,
  body_line INTEGER NOT NULL DEFAULT 0,
  indexed_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS boards (
  path TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  texts TEXT NOT NULL,
  mtime_ns INTEGER NOT NULL,
  size_bytes INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS board_links (
  source_path TEXT NOT NULL,
  target TEXT NOT NULL,
  is_file INTEGER NOT NULL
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

CREATE INDEX IF NOT EXISTS tags_file ON tags (file_path);
CREATE INDEX IF NOT EXISTS headings_file ON headings (file_path);
CREATE INDEX IF NOT EXISTS links_source ON links (source_path);
CREATE INDEX IF NOT EXISTS links_target ON links (target_resolved_path);

CREATE TABLE IF NOT EXISTS note_texts (
  id INTEGER PRIMARY KEY,
  body TEXT NOT NULL
);

-- Holds words only. Its row ids are those of files and note_texts.
CREATE VIRTUAL TABLE IF NOT EXISTS fts_notes USING fts5(
  title,
  body,
  content = '',
  contentless_delete = 1,
  tokenize = "unicode61 remove_diacritics 2 categories 'L* N* Co M*'"
);
CREATE VIRTUAL TABLE IF NOT EXISTS fts_words USING fts5vocab(fts_notes, 'row');

-- PDFs of the Vault. Their text comes later, from a worker.
CREATE TABLE IF NOT EXISTS pdf_files (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  path TEXT NOT NULL UNIQUE,
  parent_path TEXT NOT NULL,
  name TEXT NOT NULL,
  title TEXT NOT NULL,
  mtime_ns INTEGER NOT NULL,
  size_bytes INTEGER NOT NULL,
  pages INTEGER,
  -- waiting, read or unreadable
  state TEXT NOT NULL DEFAULT 'waiting'
);

CREATE TABLE IF NOT EXISTS pdf_pages (
  id INTEGER PRIMARY KEY,
  file_id INTEGER NOT NULL,
  page INTEGER NOT NULL,
  body TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS pdf_pages_file ON pdf_pages (file_id, page);

-- Holds words only. Its row ids are those of pdf_pages.
CREATE VIRTUAL TABLE IF NOT EXISTS fts_pdf_pages USING fts5(
  body,
  content = '',
  contentless_delete = 1,
  tokenize = "unicode61 remove_diacritics 2 categories 'L* N* Co M*'"
);
CREATE VIRTUAL TABLE IF NOT EXISTS fts_pdf_words USING fts5vocab(fts_pdf_pages, 'row');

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
  updated TEXT,
  -- Fields that few issues have, as JSON.
  extra TEXT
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

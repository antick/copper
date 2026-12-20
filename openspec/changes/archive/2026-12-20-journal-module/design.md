# Design

## Storage

Each entry is one Markdown file:

```
.copper/journal/entries/YYYY/MM/<id>.md      active entries
.copper/journal/archive/YYYY/MM/<id>.md      archived entries
```

```markdown
---
type: journal
id: 20261220-094201-a1b2
created: 2026-12-20T09:42:01.123Z
updated: 2026-12-20T09:42:01.123Z
pinned: true
---
Weekly focus for #copper:
- [ ] Draft the spec
```

- The id is `YYYYMMDD-HHMMSS-xxxx` in local time plus four random hex characters. It is
  allocated only in the main process. Year and month folders come from the same local time.
- `pinned` is written only when true. Unknown frontmatter keys are preserved on update.
- One file per entry keeps edits, archive moves and conversions independent, keeps Git
  diffs small, and avoids rewriting a shared daily file on every capture.
- Writes use `atomicWrite`. Updates compare the caller's content hash with the file on disk
  before replacing it and fail with the existing document-conflict error when they differ.
- Delete moves the file to the system Trash, the same backend notes use.
- Entry bodies are capped at 64 KiB. Empty bodies are rejected.

## Index

The index schema moves to version 5. `openIndex` already discards and rebuilds an index
whose `user_version` differs, so existing Vaults rebuild once on open with no migration.

```sql
journal_entries(path PRIMARY KEY, id, created, updated, pinned, archived, body)
journal_tags(path, tag)
```

Rows are written in `writeFileIndex` when a file under the Journal directories has
`type: journal`. Tags are parsed by a shared function used by the main process, the renderer
and the web preview: `#tag` or `#parent/child` after whitespace or at the start of a line,
ignoring fenced and inline code and Markdown headings. Tags are compared case-insensitively
and stored lowercased.

Journal files are already hidden from Notes search and note lists by the existing
`.copper/` filters in `search.ts`. Eligibility (`index/eligibility.ts`) and the watcher
(`native/watcher.ts`) learn about Journal directories through `shared/journal-paths.ts`, so
external edits to entry files reindex and refresh the timeline.

## IPC

| Command | Arguments | Result |
| --- | --- | --- |
| `list_journal_entries` | `includeArchived?` | `JournalEntry[]`, newest first |
| `create_journal_entry` | `body` | `JournalEntry` |
| `update_journal_entry` | `id`, `body?`, `pinned?`, `expectedHash?` | `JournalEntry` |
| `archive_journal_entry` | `id` | `JournalEntry` |
| `restore_journal_entry` | `id` | `JournalEntry` |
| `delete_journal_entry` | `id` | `null` |

All arguments pass the existing command contract. Ids are validated against the id format
before any path is built, so a renderer cannot address files outside Journal storage.

## Renderer

- `WorkspaceMode` gains `journal`. The activity rail shows a Journal button between Tasks and
  the spacer.
- `JournalWorkspace` reuses `TitleRegion`, `PaneResizer`, `WorkspaceTopBar` (with
  `TabStrip`), shared buttons, menus, dialogs and tooltips. Journal-only actions live in the
  content column, never in shared chrome.
- Journal tab targets are `{ kind: "view", view }` or `{ kind: "tag", tag }`. Tabs, the active
  tab and back and forward history persist in the per-Vault session as `journalTabs` and
  `activeJournalTabId`. A Journal reducer mirrors the Tasks tab reducer semantics.
- Entries render through a small Markdown-subset renderer that produces React elements
  (paragraphs, headings, lists, checklists, quotes, fenced code, inline code, emphasis,
  links, wikilinks and tags). It never injects HTML.
- Ticking a checklist item rewrites that line and saves with `expectedHash`. A conflict keeps
  the timeline unchanged, shows an error and refetches.
- Convert to issue calls `create_issue` with the first line as the title and the entry body
  as the description, then archives the entry. Promote to note creates a Markdown note at the
  Vault root with a unique name, then opens it in Notes.
- The heatmap shows the last 17 weeks of active and archived entries by local day.

## Compatibility

- Older sessions without Journal fields restore with a single All entries tab.
- Older Copper builds ignore `.copper/journal/` because it is hidden content for them.
- The index rebuild is automatic and local; Vault files are not changed.

## Verification

Native tests cover storage, ids, conflicts, archive, restore, delete, indexing and path
validation. Renderer tests cover the tab reducer, tag parsing, Markdown rendering, session
normalization and the workspace flows. The web preview bridge implements the same commands so
`pnpm dev:web` and browser checks exercise Journal.

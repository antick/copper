# Changelog

## Unreleased

- Switching workspaces during Journal promotion no longer allows a duplicate note. Finishing a promotion or a delayed Open note request respects your latest navigation.

- Journal opens the exact note returned by title lookup, including filenames containing `#`. If a promoted note goes missing after indexing fails, Journal offers to create a new note and keeps the original entry.

- Journal now shortens long Unicode titles safely when promoting entries to notes. Large checklists render faster by looking up a line only when its checkbox is clicked.

- Journal preserves newer edits when a save finishes after switching workspaces. Circular YAML aliases in an entry no longer interrupt Vault indexing, and editing a Windows-formatted entry no longer adds a blank line.

- Journal keeps drafts containing NUL characters for correction and warns about unreadable or oversized external entries. Links such as `[[Work/Plan]]` now open matching `.markdown` notes and prefer exact Vault paths.

- Journal orders entries by capture time across UTC offsets. Markdown link destinations and definitions no longer add tags, and link labels keep a single click target.

- Returning to Journal during a save or index repair prevents duplicate submissions. A completed retry leaves newer repairs queued, including edits to the same file.

- Journal preserves newer drafts when a save finishes after switching workspaces. Index repair checks for unreadable files even after leaving Journal, and failed warning checks can be retried. Converting an entry to an issue keeps Markdown indentation.

- Refresh Journal entries and file warnings after reopening or reindexing a Vault. Quick Open, Vault search and New note now reveal the note from Journal. Rename file is available only for a visible, eligible file in Notes.

- Journal can retry indexing edits, moves and deletions without repeating them. URLs stay visible in checklists, formatted text and autolinks. Capturing from a parent such as `#2026` in `#2026/work` no longer appends a numeric reference.

- Journal now retries indexing a saved capture without creating another file, requires a revision for edits and preserves indentation in pasted Markdown. Tags over 200 characters or 16 levels stay as plain text so navigation stays responsive and restores consistently.

- Show the current disk version on Journal edit conflicts, report permission changes during indexing, and reveal saved entries hidden by search. If note promotion creates a file but indexing fails, open the file or retry indexing in the same session without creating another copy.

- Keep newer Journal edits active during issue conversion. Report unreadable Journal files without blocking other notes, ignore headings and code in tag counts, and exclude code examples from checklists. Tasks skips Journal storage and reuses a single discovery pass during conversion.

- Fix Journal conversion retries after archive collisions, rapid external edits and deletions, draft recovery for duplicate IDs, title links to older notes, capture from Archived and missing Notes backlinks when a Journal heading matches.

- Add Journal, a third workspace for quick, dated entries. Capture with one shortcut, organize with inline and nested `#tags`, tick checklists in place, pin, search, archive and restore, and see an activity heatmap and streak. Entries are Markdown files under `.copper/journal/`, and any entry can become a Tasks issue or a full note. The search index rebuilds once on upgrade.

- Saving a note or Journal entry no longer re-checks every link against every file; in Vaults with thousands of linked notes a save took up to several seconds and now takes milliseconds.

- Open Markdown files directly in Copper with tabs, explicit saves and external change detection. Reading mode in Notes and the viewer adds an outline, typography controls, diagrams, math, document statistics and export.

- Install pinned, repository-local OpenSpec tooling and workflow skills. Add current-behavior baseline specs, a source inventory and a workflow for planning, implementation and ongoing spec maintenance, with coverage gaps recorded explicitly.

## 0.2.2 — 2026-10-18

- Support Apple Silicon only for macOS releases; remove Intel builds and download guidance.
- Retain Windows x64 and Linux x64/ARM64 installers.

## 0.2.1 — 2026-10-18

Adds bounded, credential-free diagnostics for macOS signature and notarization verification.
The unpublished 0.2.0 tag is retained after its Intel verification failure.

## 0.2.0 — 2026-10-18

- Developer ID signed and Apple-notarized macOS installers, with verified update metadata.
- Separate Copper Dev identity, icon, and app data for everyday development.
- macOS update downloads and explicit restart, with progress and retry handling.
- Protected, repeatable release builds and complete installer checksums.
- Electron and transitive dependency security fixes since 0.1.0.

## 0.1.0 — 2026-09-27

First release from `antick/copper`. Version numbering starts fresh here; this
Electron app replaces the legacy Tauri app and its separate release feed.

### Notes

- Write Markdown with live preview, linked notes, backlinks, search, tags, and properties.
- Keep notes in a local folder, with favorites, tabs, archive/restore, and supported text, code, and image previews.
- Review and push changes from an existing Git vault after granting permission.

### Tasks

- Organize issues into projects, searchable lists, and kanban boards.
- Set statuses, priorities, labels, and due dates, and customize project workflows.
- Use project overviews, persistent task tabs, pinned projects, resizable issue columns, and keyboard-accessible board movement.
- Store projects and issues as Markdown files alongside your notes.

### Desktop and website

- Run on Electron with Copper branding, light and dark palettes, and shared Notes/Tasks navigation.
- Keep files local without an account, with guarded file access and opt-in Git and remote images.
- Add the landing page with Notes and Tasks screenshots.
- Organize the desktop app and Astro landing page in a pnpm/Turborepo workspace.

### Release status

- Include macOS Apple Silicon/Intel DMG and ZIP, Windows x64 EXE, and Linux x64/ARM64 AppImage and DEB installers.
- macOS uses ad-hoc signing; Windows has no publisher certificate. Installation warnings are documented, and updates are manual.
- Saved task views, dependencies, milestones, and note-checkbox ingestion are not included.
- Legacy installations use a different update feed and need a fresh installation from this repository. Back up your vault before migrating.

## Legacy history

The previous repository recorded a Tauri 0.1.0 release on 2026-08-18. Its
version numbers and installers do not belong to this repository’s release series.
The development version 0.2.0 was reset to 0.1.0 for this first release.

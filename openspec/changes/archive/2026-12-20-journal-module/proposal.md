# Proposal

## Why

Notes suit long-form documents and Tasks suit tracked work, but there is no fast place to
capture short, dated thoughts. Today a quick idea has to become a note with a name and a
folder, or an issue with a status. Both add friction and clutter the Vault.

## What Changes

Add **Journal**, a third workspace module next to Notes and Tasks.

- A composer at the top of a reverse-chronological timeline captures a short Markdown entry
  with one shortcut. Entries never ask for a title, folder or status.
- Each entry is one Markdown file in the Vault under `.copper/journal/`, owned by the main
  process, which allocates its id and path.
- Inline `#tags` (including nested `#parent/child`) build a tag tree in the sidebar.
- Entries support checklists that can be ticked in place, pinning, editing, archiving,
  restoring and deleting to the system Trash.
- Built-in views: All entries, Today, Pinned, Open checklists and Archived, plus text search.
- An activity heatmap and streak in the sidebar show capture history.
- An entry can be converted into a Tasks issue or promoted into a full note.
- Journal tabs and the active tab persist per Vault, like Tasks tabs.

## Capabilities

### New Capabilities

- `journal`: Journal entry storage, capture, editing, organization and views.

### Modified Capabilities

- `application-shell`: The activity rail exposes Journal as a third workspace mode.
- `settings-session`: The per-Vault session stores Journal tabs and the Journal workspace mode.
- `search-index`: The index records Journal entries and keeps them out of Notes surfaces.

## Current behavior

- The activity rail switches between Notes and Tasks only (`activity-rail.tsx`).
- `.copper/` content other than task sources is excluded from the index, the watcher and the
  file tree (`shared/task-paths.ts`, `index/eligibility.ts`, `native/watcher.ts`).
- Sessions accept `workspaceMode` values `notes` and `tasks` only (`native/settings.ts`).

## Non-goals

- Accounts, sharing, public feeds, reactions or any network service. Journal stays local-first.
- Image and file attachments inside entries. Entries may link to Vault files with Markdown
  links, but uploading into Journal is deferred.
- Rich-text editing. The composer and editor are plain Markdown text areas; entries render
  a safe Markdown subset.

## Unresolved questions

- Whether Journal should gain a daily-digest export. Deferred until usage shows demand.

## Impact

Main-process storage service and IPC commands, the SQLite index schema (version bump with
automatic rebuild), watcher eligibility, the renderer shell, session persistence, the web
preview bridge, styles and tests.

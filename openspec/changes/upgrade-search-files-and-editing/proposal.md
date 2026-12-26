## Why

Saving a note changes its file permissions and probably its line endings, search returns more notes as words are added and misses words in languages without spaces, and many files in a Vault never appear. People also need more ways to find, write, revise, plan and share without leaving their own files.

## What Changes

The work has eight groups. `tasks.md` lists all 88 items.

- **A. Fix first**: keep permissions and line endings, rename letter case, several cursors, other encodings, local version history, a Trash fallback, a save round-trip test and speed checks.
- **B. Search and organize**: every word must match, filters with a builder, all languages, word forms, synonyms, live lists, views kept in Markdown, tags and links.
- **C. Files**: show every file, tables for CSV, trees for JSON and YAML, media, more file actions and selecting several files.
- **D. Writing and editing**: custom shortcuts, Vim keys, zoom, folding, tables, a Markdown checker, splitting and merging notes, and editor aids.
- **E. Revising and AI**: phrase versions, cuts, margin comments, writing checks, an AI privacy boundary, questions about notes, whole-note edits and MCP.
- **F. Floating note and focus**: a floating note, note windows, daily notes, privacy and word goals.
- **G. Calendar and long documents**: one calendar, reminders, `.ics` events, a Today page and combined notes.
- **H. Import, export and appearance**: a Vault check, more export formats, links into the app, layouts, typography, themes and a tutorial.

**BREAKING**: a search with several words shows only notes that contain all of them. Matching any word stays one click away.

## Capabilities

### New Capabilities

- `daily-notes`: one note per day from a template
- `calendar`: dated work, events and reminders in one place
- `combined-notes`: several notes read and edited as one document
- `revision`: phrase versions, cuts, comments and writing checks
- `agent-access`: MCP access for other apps
- `vault-import`: check an existing Vault and bring over settings

### Modified Capabilities

- `vault`, `search-index`, `notes-workspace`, `markdown-editor`, `properties-backlinks`, `commands`, `settings-session`, `document-reader`, `desktop-platform`, `boards`, `assistant`, `git-integration`, `focus`, `application-shell`

## Impact

Desktop main process, preload contract, renderer, the local index (rebuilt once) and settings. No account, sync service or telemetry is added. New data in a Vault lives under `.copper/`.

## Non-goals

Sync, mobile apps, SSH folders, cloud picture hosting, running code from notes, a plugin system, translation of the app and unattended AI access to files.

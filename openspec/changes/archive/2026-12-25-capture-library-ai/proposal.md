# Proposal

## Why

Copper already has notes, a Journal, tasks, attachments, autosave and full-text search. It cannot
open PDFs, keep highlights, call an AI model or lay out notes on a board. Two editor gaps also make
notes harder to manage: invalid frontmatter only shows a generic message in the Properties panel,
and blocks can only be moved one line at a time. This change adds those features in a way that
fits Copper's local-first, no-account model, as one tracked increment delivered in a single pull
request.

## Feature inventory

Status: **Done** means it already ships in Copper (verified in code). **Partial** means a related
feature exists but the adopted behavior is missing. **New** means it is not in Copper yet.
**Not adopted** means it is out of scope for this change and is a non-goal.

| # | Feature | Status in Copper | Covered by |
| --- | --- | --- | --- |
| 1 | Notes autosave as you type | Done (debounced save queue) | markdown-editor |
| 2 | Rich text notes with headings and lists | Done (Markdown live preview) | markdown-editor |
| 3 | Search across all notes | Done (SQLite FTS5) | search-index |
| 4 | Categories as virtual folders with colors | Done in another form (folders, favorites, properties, projects) | notes-workspace |
| 5 | Offline-first, local storage | Done (Vault folder, no account) | vault |
| 6 | Add PDFs to the library and read them in the app | New | library |
| 7 | Add a web link as a library item | Not adopted (removed from scope) | non-goal |
| 8 | One companion note per item | New | library |
| 9 | Annotations and highlights on library items | New | library |
| 10 | "Uncategorized" staging area for new items | New (library inbox folder) | library |
| 11 | AI summaries with 5 templates (overview, detailed analysis, key findings, method, critical review) written into the note | New | assistant |
| 12 | Ask AI to explain a confusing passage | New | assistant |
| 13 | Bring your own AI | New | assistant |
| 14 | Canvas to arrange items and notes visually | New (boards and sketches) | boards |
| 15 | Quick-entry box and day-grouped timeline | Done (Journal composer and timeline) | journal |
| 16 | Capture from anywhere (global shortcut) | Not adopted (removed from scope) | non-goal |
| 17 | Capture photos and screenshots into an entry | Not adopted (removed from scope) | non-goal |
| 18 | Link preview cards (image, title, domain) | Not adopted (removed from scope) | non-goal |
| 19 | Lists with item counts in the sidebar | Partial (Notes All/Favorites, projects, Journal tags have counts; folders do not) | notes-workspace |
| 20 | Saved lists that collect matching items | New (saved searches) | notes-workspace |
| 21 | Voice dictation into an entry | Not adopted (removed from scope) | non-goal |
| 22 | Agents auto-organize entries into lists and tags | New (suggestions the user accepts) | assistant |
| 23 | Summaries of links and articles | New | assistant |
| 24 | Scheduled routines (daily brief, weekly recap) | New (on-demand and scheduled recap notes while the app runs) | assistant |
| 25 | Every AI claim keeps provenance to its source entries | New | assistant |
| 26 | Turn an entry into next steps | Partial (manual convert to issue exists; AI suggestion is new) | assistant |
| 27 | Long entries fade out with an expand control | Not adopted (removed from scope) | non-goal |
| 28 | Visual refinements: pill date dividers, mono caps metadata, larger card radii, timeline rail | New (within Copper tokens and themes) | design tasks |
| 29 | Scholarly search, daily discovery feed, audio summaries | Not adopted (needs a cloud service) | non-goal |
| 30 | End-to-end encrypted cloud sync | Not adopted (Copper stays account-free; Git integration exists) | non-goal |
| 31 | Named agent personas and community agents | Not adopted | non-goal |
| 32 | Publishing, public API, hosted web search | Not adopted (cloud service) | non-goal |
| 33 | Paid AI credits | Not adopted (bring your own key or local model only) | non-goal |
| 34 | Clear error for invalid frontmatter YAML, with the line and reason | Partial (Properties panel shows a generic "Malformed frontmatter" message; the editor hides the broken block) | markdown-editor |
| 35 | Move blocks: list items with their children, paragraphs, fences and tables by keyboard, heading sections, and a drag handle | Partial (Alt+Up/Down moves single lines only) | markdown-editor |
| 36 | Links in other notes follow a renamed or moved note | Partial (only companion notes and boards) | vault |
| 37 | Suggest notes and headings after `[[` | New | markdown-editor |
| 38 | Templates for new notes and in the `/` menu | New | markdown-editor |
| 39 | Notes as a table or board by property | New | notes-workspace |
| 40 | Quiet writing mode | New | markdown-editor |
| 41 | Rewrite selected text with AI in place | New | assistant |
| 42 | Editor right-click menu and property suggestions | New | markdown-editor, properties-backlinks |
| 43 | Folder icons and colors, path above the title, mini outline | New | notes-workspace, markdown-editor |
| 44 | Month calendar in Journal | New (next to the activity grid) | journal |
| 45 | Hide folders from the Vault | New | notes-workspace, settings-session |
| 46 | Paste images and formatted text into a note | New | markdown-editor |
| 47 | Shortcuts for more formats | Partial (bold, italic and link) | markdown-editor |
| 48 | Resize images in a note | New | markdown-editor |
| 49 | Formatting and images while writing in Journal | New | journal |
| 50 | Task boards inside a note | New | markdown-editor |
| 51 | Keep the window on top | New | desktop-platform |
| 52 | Large first letter | New | markdown-editor |

## What Changes

- **Library**: list PDFs in the Vault tree, open them in a reader tab, add PDFs from a new "Add to
  library" flow, keep one companion Markdown note per PDF, and save highlights and comments as
  Markdown quotes in that note.
- **Editor**: show invalid frontmatter in place with its line and reason, keep the broken block
  visible, and move whole blocks (list items with their children, paragraphs, fences, tables and
  heading sections) with Alt+Up/Down or a drag handle.
- **Notes sidebar**: item counts on file-tree folders and saved searches as user-managed lists.
- **Assistant (optional, off by default)**: connect a ChatGPT or Claude plan, an API key or a local Ollama
  model. Summary templates, explain selection, link summaries, tag and list suggestions,
  entry-to-issue suggestions and recap notes. Every result is plain Markdown that cites its source
  notes or entries. Keys are stored with the OS keychain via Electron `safeStorage`.
- **Boards and sketches**: two drawing types. Boards (React Flow and perfect-freehand) arrange
  cards for text, notes, PDFs, images and links with arrows, groups, shapes, sticky notes and pen
  strokes, stored as JSON Canvas `.canvas` files. Sketches embed Excalidraw for freeform drawing,
  stored as `.excalidraw` files.
- **Design refinements**: Journal timeline rail, pill date dividers, mono caps metadata labels and
  card radius updates expressed through existing theme tokens in every palette.

## Capabilities

### New Capabilities
- `library`: PDF items in the Vault, the PDF reader, companion notes and highlights saved to
  Markdown.
- `assistant`: optional bring-your-own AI provider settings, secret storage, and AI actions whose
  output is Markdown with provenance.
- `boards`: boards stored as JSON Canvas files and sketches stored as Excalidraw files.

### Modified Capabilities
- `vault`: the tree lists PDF files as openable items, and links follow renames.
- `markdown-editor`: invalid frontmatter errors, block moves and opening links with Cmd/Ctrl+click.
- `notes-workspace`: folder counts, saved searches and PDFs in the note list.
- `settings-session`: new Library, Assistant, Templates and Hidden folders settings sections.
- `journal`: month calendar, day view, and formatting and images while writing.
- `desktop-platform`: keep the window on top.
- `properties-backlinks`: property suggestions and labelled links.

## Non-goals

Items 7, 16 to 18, 21, 27 and 29 to 33 in the inventory. No cloud account, no hosted sync, no paid credits, no telemetry
of note content. AI never runs without explicit configuration and an explicit user action or
schedule the user created.

## Resolved planning questions

- Recap routines run only while Copper is running; a missed routine runs once at next launch
  (design.md).

## Impact

- New dependencies: `pdfjs-dist` (PDF rendering, Apache-2.0), `@anthropic-ai/sdk` (assistant), and
  `@xyflow/react`, `perfect-freehand` and `@excalidraw/excalidraw` (all MIT) for boards and sketches.
- Main process: new IPC commands for library import, assistant requests and secret storage. Frontmatter errors report the file line. All network access goes through the main process
  with explicit user action.
- Renderer: PDF reader tab, library flows, frontmatter error decorations, block move commands and
  drag handle, assistant panel, board and sketch views, settings routes.
- Data: new files live in the Vault as Markdown, PDFs, `.canvas` and `.excalidraw` JSON. No existing file format
  changes. AI keys are stored outside the Vault and outside `settings.json`.
- Docs: README, CHANGELOG, `docs/` feature pages, baseline and source inventory.

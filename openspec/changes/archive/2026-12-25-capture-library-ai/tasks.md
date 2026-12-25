Tasks use the inventory numbers from proposal.md (for example `#6`). Section 1 records features
that already ship, verified in code on 2026-12-23; they count as done. Everything else is open.
All work lands in one pull request, one commit per task group.

## 1. Already in Copper (verified, no work needed)

- [x] 1.1 #1 Notes autosave as you type (`apps/desktop/src/features/editor/document-save-queue.ts`, 400ms debounce, `document-save-queue.test.ts`)
- [x] 1.2 #2 Rich text notes through Markdown live preview (`live-preview-decorations.ts`)
- [x] 1.3 #3 Full-text search across notes (SQLite FTS5 `fts_notes`, `electron/native/search.ts`, `search.test.ts`)
- [x] 1.4 #4 Categories covered by folders, favorites, properties and projects (notes-workspace, tasks specs)
- [x] 1.5 #5 Offline-first local Vault with no account (vault spec)
- [x] 1.6 #15 Journal quick-entry composer and day-grouped timeline (`journal-composer.tsx`, `journal-model.ts`, `service.test.ts`)
- [x] 1.7 #19 (part) Sidebar counts for Notes All/Favorites, projects and Journal tags (`left-sidebar.tsx`, `project-nav-list.tsx`, `journal-sidebar.tsx`)
- [x] 1.8 #26 (part) Manual entry-to-issue conversion (journal spec, Conversion requirement)

## 2. Shared foundations

- [x] 2.1 Add a `pdf` kind to `electron/native/files/classification.ts`; update `classification.test.ts` and `tree.test.ts` to expect PDFs while other binaries stay hidden (vault delta)
- [x] 2.2 Add a main-process network module for link summaries (Node `http`/`https`, so the address is checked for the connection itself): http(s) only, private address block, timeout, size and redirect caps; unit tests for each limit
- [x] 2.3 Binary reads for PDFs: `read_binary_file` accepts the `pdf` kind after a `%PDF-` check, with a 200 MiB cap; tests
- [x] 2.4 Library folder setting (default `Library/Inbox`) validated like the attachment folder in both processes, shown on the Files & Links settings page; tests
- [x] 2.5 Add the Assistant settings route and nav entry (nothing is experimental, so there is no Experimental page) in `src/routes/settings/` and `settings-layout.tsx`; tests
- [x] 2.6 Add design tokens for every theme: `--radius-card`, `--radius-pill`, `--font-meta`, `--font-meta-tracking` and `--timeline-rail`, which mixes each theme's accent and border colors; solid high-contrast and forced-colors fallbacks (#28)

## 3. Editor additions

- [x] 3.1 #34 Frontmatter problem finder (block bounds, `parseDocument`, file line, short reason) in the renderer and the main process; main-process error message carries the file line; tests for syntax errors, a missing closing line, duplicate keys and valid YAML
- [x] 3.2 #34 Editor marker and reason widget on the error line in live preview and source mode; keep invalid frontmatter visible in live preview; Properties panel shows the reported line and reason; tests
- [x] 3.3 #35 Block resolver (list items with children, heading sections, top-level blocks after frontmatter) and reorder function that keeps separators and swaps ordered list numbers; tests
- [x] 3.4 #35 Alt+Up/Down block move ahead of the default keymap, cursor kept in the moved block, one undo step, line-move fallback on blank lines and multi-block selections; tests
- [x] 3.5 #35 Drag handle in live preview with pointer drag, drop indicator, Escape cancel, hidden when read-only or in limited decoration mode; tests
- [x] 3.6 Cmd/Ctrl+click opens Markdown, wiki, page and web links in the editor; plain clicks still place the cursor; tests

## 4. Library

- [x] 4.1 #6 PDF reader tab with pdf.js (lazy-loaded worker): pages, zoom, text selection, find, last page per file (localStorage, like reading mode); error state with open-in-system-viewer; tests
- [x] 4.2 #6 #8 #10 Add to library for PDFs: copy into `Library/Inbox/` (configurable), collision suffixes, companion note with `type`, `source`, `added`; offer a companion note for PDFs already in the Vault; tests
- [x] 4.3 #8 Query `source` frontmatter from the index, with a file-name fallback and source updates on rename; find the companion note after renames; open the note in a split pane from the reader; tests
- [x] 4.4 #9 Highlights: select text, Highlight with optional comment, append Markdown block with a `file.pdf#page=N` link under a Highlights heading through the revision-checked save; draw highlights from the note; occurrence index; "not found on page" list; page links in notes open the reader at that page; tests
- [x] 4.5 Add to library entry points: command palette and file tree context menu
- [x] 4.6 List PDFs with the notes of a folder in the note list, sorted by modified time; tests

## 5. Design

- [x] 5.1 #28 Journal visual refinements: timeline rail with entry dots, pill day dividers, mono caps metadata, card radius tokens; check every light and dark theme

## 6. Notes sidebar

- [x] 6.1 #19 Folder counts in the file tree, nested and live-updating; tests
- [x] 6.2 #20 Saved searches: Save as list, sidebar section with counts, open, rename, reorder, pin, delete; per-Vault session state; tests

## 7. Assistant

- [x] 7.1 #13 Provider transports: Anthropic (`@anthropic-ai/sdk`, default `claude-opus-5-6`), Responses API, Chat Completions, Ollama and Claude Code, with streaming, cancel, refusal and cut-off handling; model lists; tests with fake servers and a fake Claude Code
- [x] 7.2 #13 API keys and ChatGPT sign-in (registration, ID token checks, refresh, sign-out) stored with `safeStorage` in app data; the renderer sees only which providers have a key; refuse without encryption; keyring on Hyprland and similar; tests
- [x] 7.3 Assistant settings page: provider, model, key, Ollama URL, Test connection, data retention note; assistant hidden until configured
- [x] 7.4 Streaming IPC channel with cancel; side panel UI reusing shared panels and focus return
- [x] 7.5 #11 Summaries with the five templates for notes, library items and Journal ranges, inserted under a template heading marked AI generated; failure leaves the note unchanged; tests
- [x] 7.6 #12 Explain selection from notes and the PDF reader, Insert into note as a quote with source; tests
- [x] 7.7 #25 Provenance: numbered inputs, cited output mapped to wiki, entry and PDF page links; tests that uncited claims get no invented sources
- [x] 7.8 #22 #26 Organize suggestions: tags, folder and next-step issues, applied only on accept through existing saves; tests
- [x] 7.9 #24 Recap routines: daily and weekly, scheduler while running, missed run at launch, no duplicates by `period`, failure state when the provider is missing; tests with a fake clock
- [x] 7.10 #23 Link summaries for web links in notes; tests

## 8. Boards and sketches

- [x] 8.1 #14 `canvas` and `sketch` file kinds for `.canvas` and `.excalidraw` (text JSON, modified time in the tree); New board and New sketch in the command palette and folder menus; boards and sketches in the note list; tests
- [x] 8.2 #14 JSON Canvas 1.0 parse and serialize keeping unknown fields; invalid files open read-only with the reason; tests
- [x] 8.3 #14 Shared debounced, revision-checked autosave for drawing views with conflict reload or keep; tests
- [x] 8.4 #14 Board view with React Flow: pan, zoom, fit, minimap, text cards with Markdown, sticky notes, shapes, colors, resize, delete, undo and redo
- [x] 8.5 #14 File cards for notes, PDFs and images from a Vault file picker, link cards, opening files beside the board and links in the browser
- [x] 8.6 #14 Arrows between card sides with labels; labelled groups that move their cards
- [x] 8.7 #14 Pen and eraser with perfect-freehand strokes stored in `copperStrokes`; tests for stroke paths and hit testing
- [x] 8.8 #14 Renames through Copper update board file cards, including folder renames; tests
- [x] 8.9 #14 Sketch view with Excalidraw: load and save `.excalidraw`, theme, bundled fonts, no network, hidden outside load and save actions; tests for the file format

## 11. Writing and organizing notes

- [x] 11.1 #36 Links follow renames of files and folders, with a message and Undo; tests
- [x] 11.2 #37 `[[` suggestions for notes, aliases and headings; heading links open at the heading; tests
- [x] 11.3 #38 Templates in the `/` menu and New note from template; tests
- [x] 11.4 #39 Table and board views of saved searches with filters, sorting and grouping; tests
- [x] 11.5 #40 Quiet writing; tests
- [x] 11.6 #41 Rewrite a selection with AI in place; tests
- [x] 11.7 #42 Editor context menu and property suggestions; tests
- [x] 11.8 #43 Folder icons and colors, folder path above the title, mini outline; tests
- [x] 11.9 #44 Journal month calendar; tests
- [x] 11.10 #45 Hidden folders; tests
- [x] 11.11 #46 Paste images and formatted text, and paste as plain text; tests
- [x] 11.12 #47 Formatting shortcuts that no longer clash with app shortcuts; tests
- [x] 11.13 #48 Resize images in notes; tests
- [x] 11.14 #49 Write Journal entries in the note editor, with pasted images shown in entries; tests
- [x] 11.15 #50 Task boards in notes; tests
- [x] 11.16 #51 Stay on top
- [x] 11.17 #52 Large first letter; tests

## 9. Verification

- [x] 9.1 Focused tests per group, then `pnpm test`, `pnpm typecheck`, `pnpm lint`
- [x] 9.2 Electron and native tests for IPC, network, secrets, frontmatter errors and scheduler
- [x] 9.3 `pnpm build:web` and `pnpm build:desktop`; check the lazy pdf.js chunk
- [x] 9.4 Run the app and check core flows: invalid frontmatter, block moves by keyboard and drag, add PDF, highlight, boards, sketches, saved search, summary and recap through a stand-in server, canvas. Real provider accounts are listed as a gap in the baseline
- [x] 9.5 Accessibility and responsive checks for the editor drag handle, reader, assistant panel, settings pages, boards and sketches in light and dark themes
- [x] 9.6 `git diff --check` and review the final diff

## 10. Docs and specs

- [x] 10.1 Update README features and screenshots, CHANGELOG, and add `docs/` pages for Library and Assistant privacy
- [x] 10.2 Update `openspec/baseline.md` coverage rows and `openspec/source-inventory.md` with implementation and test references
- [x] 10.3 Run `pnpm run specs:check`
- [x] 10.4 Sync deltas into `openspec/specs/` with `$openspec-sync-specs`, then archive the change after verification

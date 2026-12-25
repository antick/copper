# Design

## Context

See proposal.md for motivation and the feature inventory. Relevant current state, verified in code:

- `electron/native/files/classification.ts` allows only `markdown|text|code|data|image`; tests
  assert PDFs are hidden (`classification.test.ts`, `tree.test.ts`). Those assertions change on
  purpose in this change, with new tests for PDF and canvas files.
- Images open in `src/features/editor/image-viewer.tsx`. Dropped files import through
  `electron/native/files/attachments.ts` into the `attachmentFolder` setting.
- Journal already has the composer (`journal-composer.tsx`) and day-grouped timeline
  (`journal-model.ts`, `journal-workspace.tsx`).
- The editor is CodeMirror 6 with `@codemirror/lang-markdown` (`create-editor.ts`). It uses the
  default keymap, so Alt+Up/Down moves single lines. Live preview hides frontmatter through
  `hidden-frontmatter.ts` and `live-preview-decorations.ts` whenever the cursor is outside it,
  even when the YAML is broken. The Markdown parser has no frontmatter support, so a frontmatter
  block parses as a thematic break and a setext heading.
- The Properties panel reads values through the main process (`electron/native/markdown/
  frontmatter.ts`). A YAML error there shows only "Malformed frontmatter" in the panel, and the
  parser's line number counts from inside the block, not from the file.
- No network fetch code exists in the main process. No AI code, no `safeStorage` use.
- Theme tokens live in `src/styles/theme-palette-light.css` and `theme-palette-dark.css`
  (`--radius: 8px`, `--radius-sm: 6px`, Inter Variable UI font, `ui-monospace` mono).
- Settings routes live under `src/routes/settings/`, listed in
  `src/features/settings/settings-layout.tsx`. The settings shape is validated in
  `src/lib/copper/settings.ts` and `electron/native/settings.ts`.

## Goals / Non-Goals

**Goals:**
- Every new artifact is a plain file in the Vault (PDF, Markdown, `.canvas`, attachments).
- All network and AI calls run in the main process behind validated IPC, only after a user action
  or a routine the user created.
- Reuse shared chrome: `WorkspaceTopBar`, `TabStrip`, split panes, menus, dialogs and save queue.

**Non-Goals:**
- No new storage formats for existing notes, issues or Journal entries.
- No background service when Copper is closed.
- No Claude access through OpenAI-compatible shims.

## Decisions

### PDF rendering with pdf.js in the renderer
Use `pdfjs-dist` (Apache-2.0) and its `PDFViewer` from `pdfjs-dist/web/pdf_viewer.mjs`, which
already provides lazy page rendering, the text layer, zoom and `PDFFindController`. It is a dev
dependency because Vite bundles it into the renderer; the packaged app never needs its optional
native canvas package. The reader chunk loads lazily on first PDF open, and the worker is a bundled
file URL, which the CSP allows through `script-src 'self'`. Bytes come from the existing
`read_binary_file` command, which now accepts the `pdf` kind after a `%PDF-` signature check, with
a 200 MiB cap instead of the 25 MiB text cap. pdf.js is told not to fetch anything (`useWasm:
false`, `useWorkerFetch: false`, no CMap or standard font URLs), because `connect-src` stays
`'none'`. Trade-off: some CJK PDFs without embedded fonts and JPEG 2000 images
render with fallbacks. Alternative: Chromium's built-in PDF viewer in a `<webview>`. Rejected
because it gives no access to text selection for highlights and no theme control.

The last page per file is kept in `localStorage` under `pdf:<vaultId>:<path>`, the same pattern as
reading mode's scroll position.

### Library import and companion notes
"Add PDF to Library" opens a native file dialog in the main process, so the renderer never sends a
source path. The PDF is copied into the `libraryFolder` setting (default `Library/Inbox`,
validated with the attachment folder rules) with `COPYFILE_EXCL`. The name stem gets the first
numeric suffix for which neither `<stem>.pdf` nor `<stem>.md` exists. The companion note sits beside
the PDF:

    ---
    type: library-item
    source: Library/Inbox/paper.pdf
    added: 2026-12-23
    ---

    # paper

    [Open PDF](paper.pdf)

For a PDF already in the Vault, the same command creates only the note. The note list shows PDFs
with the notes of the selected folder, taken from the file tree (whose PDF nodes carry `mtimeNs`),
not from the note index, so search, counts, backlinks and wiki links stay notes-only. `find_library_note`
queries the index with `json_extract(frontmatter_json, '$.source')` for the PDF path, and falls
back to a `library-item` note whose `source` has the same file name, which covers PDFs moved
outside Copper.

### Highlights live only in the companion note
Each highlight is appended under a `## Highlights` heading (created when missing) as:

    > quoted text
    > [p. 3](paper.pdf#page=3)

    Optional comment.

The link is a standard relative Markdown link, so it also works in other Markdown apps. When the
same text appears more than once on the page, `&n=2` records which occurrence was selected. The
reader parses quote blocks whose link points to its PDF and draws them with the CSS Custom
Highlight API over the text layer, matching text with whitespace ignored. Highlights it cannot find
are listed as "not found on page". The write uses a new `appendToNote` helper that follows the
Properties panel pattern: document write lock, flush open editors, read, change, save with the
expected hash, then update the query cache and index. Alternative: a sidecar JSON with coordinates.
Rejected: it duplicates state and breaks the "Markdown is the source of truth" rule.

Reading mode keeps the `#page=N` fragment when it resolves a link and opens the reader at that page.
In the editor, Cmd+click (macOS) or Ctrl+click opens Markdown, wiki, page and http(s) links; a plain
click still places the cursor. Web links go through a preload `openExternal` method that reuses the
existing `copper:open-external` check. The reader's highlight list also marks highlights that are
not found on their page. Renaming
a PDF through Copper updates its companion note's `source`, also when that note is in Archive.

### Network fetches in the main process
Link summaries use one module with Electron `net`. Limits: http and https only, no private or
loopback addresses at connection time, 20 second timeout, 3 MiB response cap,
redirects capped at 5. No content is written to the Vault without a user action.

### Invalid frontmatter errors
One rule decides where frontmatter ends in both processes: the file starts with `---` and the
block ends at the next line that starts with `---`, the same rule the main-process parser already
uses. The YAML between them is parsed with the `yaml` package's `parseDocument`, and the first
error's line is shifted by the block's first line so it is a file line. The main process puts the
file line and the parser's short reason (without its code excerpt) in the error message, and the
Properties panel shows that message. In the editor, a state field computes the same problem and
adds a line class on the error line plus a block widget below it with the reason. While the
problem exists, both frontmatter-hiding paths in live preview leave the block visible. Large
documents in limited decoration mode still get the check, because it only reads the frontmatter.

### Block moves
Block boundaries come from the Lezer Markdown tree, read with `ensureSyntaxTree` and a short
timeout; if the tree is not ready, the command falls back to the default line move. The resolver
returns the block at the cursor and its sibling list:
- inside a list item: the innermost `ListItem` with its nested lists; siblings are the items of
  the same list;
- on an ATX heading line: the section up to the next heading of the same or higher level;
  siblings are sections of the same level inside the same parent section;
- otherwise: the top-level node at the cursor (paragraph, fence, table, quote, thematic break, or
  a heading line as a single block); siblings are all top-level nodes after the frontmatter.

Ranges are extended to whole lines and trailing blank lines are trimmed. A move rewrites only the
span covering the affected siblings: the blocks are reordered while the separators between
positions (blank lines or a single newline) stay where they are, so spacing does not drift. When
two numbered list items swap, their numbers are swapped too. The cursor keeps its offset inside
the moved block. Alt+Up/Down bind ahead of the default keymap and return false for blank lines and
multi-block selections, so the default line move still runs there.

### Drag handle
A view plugin shows one handle, absolutely positioned in the editor's left padding, next to the
first line of the block under the pointer, using the same resolver. Pointer events (not native
HTML drag and drop, which would conflict with file drops) drive the drag. While dragging, a line
marks the nearest gap between siblings, and dropping calls the same reorder function with the
target index. Escape or a drop outside the sibling span cancels. The handle is `aria-hidden`,
because Alt+Up/Down is the keyboard path, and it is not shown in read-only notes, source mode or
documents in limited decoration mode.

### Assistant providers
One request shape (system text, prompt, model, abort signal, text callback) with five transports in
the main process:
- **Anthropic** via `@anthropic-ai/sdk`, default model `claude-opus-5-6` at medium effort. The model
  is editable. It needs 30-day data retention; settings point zero-retention users to
  `claude-opus-5-5`. `refusal` is shown as an error, without fallbacks, because the request is the
  user's own.
- **Responses API** for an OpenAI key and for a ChatGPT plan, with only the fields plan use allows.
- **Chat Completions** for OpenRouter, DeepSeek, Gemini, Mistral, Groq, xAI and custom servers.
- **Ollama** via its native API, asking for a context window that fits the input, because Ollama
  drops the overflow silently.
- **Claude Code** as a child process.

Model lists come from each provider, so few model names are hardcoded. Prompts are sent once per
action and are not cached: repeat runs on the same text are rare, and a cache write costs more.

### Subscriptions and provider terms
Checked on 2026-12-24.
- **ChatGPT:** OpenAI publishes a flow for open-source, locally hosted apps
  (https://developers.openai.com/siwc/token-sharing-open-source): dynamic client registration, a
  loopback callback with PKCE, state and nonce, the `chatgpt.tokens.use.direct` scope, a stable
  random host id, and rotating refresh tokens. Copper validates the ID token against OpenAI's keys,
  serializes refreshes, revokes on sign-out and links to usage settings. Paid or hosted apps would
  need OpenAI's approval, so this must be revisited if Copper stops being open source and local.
- **Claude:** Anthropic's terms (https://code.claude.com/docs/en/legal-and-compliance) forbid other
  apps from offering a claude.ai login, handling its tokens, or routing requests through plan
  credentials for users. They allow products to run the unmodified Claude Code when each user signs
  in with their own account and no sign-in method is disabled. Copper therefore spawns the user's
  own install, never reads its credentials and avoids `--bare`, which blocks plan sign-in. The
  boundary between the two rules is Anthropic's to interpret, so an API key stays the alternative.

Claude Code runs in an empty temporary folder with tools, MCP servers, plugins and the browser
turned off. `--tools ""` alone kept browser tools on, so Copper also passes `--no-chrome` and stops
any run whose first event lists a tool.

### Untrusted content
Notes, PDFs and web pages can contain instructions aimed at the model. The model has no tools, its
suggestions are checked against real folders and valid tags, and images and HTML are removed from
every answer, because a remote image address could carry Vault text out.

### Secrets through safeStorage
Keys and ChatGPT tokens are one JSON document encrypted with Electron `safeStorage` in app data. The
renderer only learns which providers have a key. Saving is refused when encryption is unavailable
or when Linux offers only `basic_text`, a fixed password. Chromium picks `basic_text` on desktops it
does not know, such as Hyprland, even with a keyring running, so Copper asks for
`gnome-libsecret` there.

### Provenance format
Assistant output ends each section with a `Sources:` line of relative Markdown links to notes, Journal
entries or PDF pages. Inputs are numbered when sent to the model and the model must cite
numbers. Copper maps the numbers back to links and drops uncited claims' citations rather than
inventing them.

### Recap routines while running
Routines are stored with the assistant settings in app data (time, cadence, scope, output folder). A scheduler in the main
process checks every minute and at launch, and writes a recap only if no recap for that period
exists for that routine, found by `type: recap`, `period` and `routine` frontmatter. Missed routines run once at next launch.
A period runs from the end of the last completed one (`coveredTo`) to a scheduled time, so entries
written after a recap, or before runs that were missed or failed, are in the next one. The first
recap covers one day or week. Only text that is too long moves `coveredTo` past a failure, because
it would fail again. Run now writes a failed or missing period first. Otherwise it covers the time
since the last recap under its own key and name (`early-<cadence>-<day>-HHMM`), so it never stands in for
the full recap. Network, provider and limit errors are retried after 5, 15 and
60 minutes; other errors need the user. The failed period is stored, and Run now writes it first.
This resolves the proposal's open question: no running when closed.

### Saved searches in session state
Saved searches are per-Vault session state (name, query, order, pinned), like Tasks collections,
never written into Markdown. Counts come from the index query.

### Boards and sketches
Two file kinds, both UTF-8 JSON read and saved through the existing text commands, so revision
checks and atomic writes come for free: `canvas` for `.canvas` boards and `sketch` for
`.excalidraw` sketches. Both are always available (no Experimental setting) and appear in the tree
and, like PDFs, in the note list. New board and New sketch create `Untitled board.canvas` or
`Untitled sketch.excalidraw` (with a numeric suffix when taken) in the chosen folder.

Boards use `@xyflow/react` (React Flow, MIT) for pan, zoom, minimap, selection, cards and edges.
A pure `json-canvas` module parses and serializes JSON Canvas 1.0 and keeps unknown top-level, node
and edge fields, so files written by other apps round-trip. Mapping to the spec:
- text cards, sticky notes and shapes are `text` nodes; sticky notes and shapes add
  `copperShape` (`sticky`, `rectangle`, `ellipse`, `diamond`), which other apps ignore and show as
  text cards;
- note, PDF and image cards are `file` nodes; web links are `link` nodes; frames are `group` nodes
  with a label;
- arrows are edges whose `fromSide`/`toSide` come from four handles per card, with `toEnd: arrow`;
- colors use the JSON Canvas presets `1` to `6` or hex values.

JSON Canvas groups are spatial, not parents, so dragging a group moves the cards whose bounds lie
inside it, worked out when the drag or arrow-key move starts. Pen strokes use `perfect-freehand` (MIT) and are kept
in a top-level `copperStrokes` array of `{ id, color, size, points: [x, y, pressure][] }` in board
coordinates, drawn as SVG paths in React Flow's viewport layer below the cards. The eraser removes
the stroke under the pointer. Double-clicking a file card opens it beside the board; a link card
opens in the browser through the preload `openExternal` method. Renaming a file through Copper
rewrites matching `file` paths in the Vault's boards (folder renames update everything under the
folder).

Sketches embed `@excalidraw/excalidraw` (MIT), loaded lazily. The file holds Excalidraw's own
JSON (`type: excalidraw`, `version: 2`, elements, app state and embedded files), written with its
`serializeAsJSON` so excalidraw.com can open it. Excalidraw loads fonts from
`window.EXCALIDRAW_ASSET_PATH` and otherwise falls back to a public CDN, which the CSP blocks, so
the build copies its font files into the renderer output and the path points there. Its theme
follows Copper's light or dark mode, and menu items that load or save outside the Vault are hidden.

Both views share a debounced autosave hook: it saves 600 ms after the last change with the hash of
the revision it read, saves at once when the view closes, and on a conflict stops saving and offers
to reload the file or keep the current drawing (which then overwrites). Unsaved contents live in the
same draft store as notes, with the hash they are based on, so a failed save, a conflict or a
restart never drops them, and flushing before a rename fails while a draft remains. When the file
changes on disk and nothing is unsaved, the view starts over from the new contents. Electron's
context bridge drops custom fields of an Error, so the preload script rejects with plain
`{ code, message }` data and `copperInvoke` rebuilds the Error; `pnpm test:startup` checks this in the
built app. Text typed in a card is handed over with every keystroke and becomes one undo step when
the edit ends. Sketch changes are measured against what Excalidraw writes for the loaded scene, not
the file's own text, so opening a sketch saves nothing. Until a stroke is serialized the sketch
holds off reloads, so a change on disk becomes a conflict. Undo and redo stay inside
each view: React Flow changes go through a small history stack, Excalidraw keeps its own.

### Design refinements through tokens
Add tokens in both palette files for every theme: `--radius-card` (12px), `--radius-pill`
(999px), `--font-meta` (mono caps label: `ui-monospace`, 10.5px, `letter-spacing: .06em`,
uppercase, with `--font-meta-tracking`) and a `--timeline-rail` color. The shared tokens live once in
the base palette block. The rail mixes each theme's accent and border colors, so every light and
dark theme gets its own rail without a per-theme value, and it turns solid under
`prefers-contrast: more` and forced colors. The Journal gets a timeline rail with entry dots and
pill day dividers. Reduced
transparency and high-contrast settings keep solid surfaces. No new palette is added, and the
42px top bar is unchanged.

### Links that follow renames
`followLinkRename` runs in the main process right after the file moved, while the index still
describes the Vault from before. It resolves every indexed wiki link before and after the move with
the resolver the index uses and rewrites the ones that would lead somewhere else, so a link to a note
whose name was just taken is fixed too. Markdown links are not in the index, so notes that contain
any are read. Text in fences and inline code is skipped. Every note is written with its revision
checked, and a failure is counted instead of stopping the rest. Undo is a rename back through the
same path. The index schema moves to version 7, because headings now leave out code and tags, and
labelled links resolve; it rebuilds itself.

### Note views
A view is a saved search with optional filters, sorting, columns and grouping, so there is one list
of saved items. The main process returns notes with their plain frontmatter values, and the renderer
filters, sorts and groups them. Dropping a card uses the same property update as the Properties
panel. The views never store anything in notes besides that property.

### Hidden folders and templates
Both are app settings like the attachment folder. The main process filters notes in SQL, before
result limits, and the renderer filters the tree only where it is shown, so restoring tabs and
finding free file names still see every file.

### Rewrite in place
The passage and the controls are editor decorations, so autosave never sees a proposal. Accepting is
one ordinary editor change.

### Pasting
Turndown (MIT, bundled) converts copied HTML with rules for tables, task lists and code. The HTML is
parsed with `DOMParser`, which runs no scripts and loads nothing. Pasted images go to the main process
as base64, which picks the file type from the image's signature. The page itself still can't read the
clipboard: it only sees what a paste event carries, and the right-click menu asks the main process to
paste.

### Task boards in notes
A board is a block decoration over its Markdown, drawn by React into a container that keeps its
identity while text around it changes. Each action parses the text, changes it with a pure function and
writes it back as one editor change, so autosave, undo and conflict handling stay the same. Two HTML
comments mark a board, because headings with checklists are common in notes that are not boards.

### Journal editor
Journal uses the note editor in a compact form without block handles, folding and the `/` menu. The
entry stays Markdown, and drafts, conflicts and saving are unchanged.

## Risks / Trade-offs

- [Bundle size grows with pdf.js] → Load the reader chunk lazily on first PDF open.
- [Fetching arbitrary URLs from the main process] → http(s) only, private address block, size and
  redirect caps, no cookies, content sanitized before writing.
- [AI output may be wrong] → Output is marked AI generated, cites sources and is inserted only on
  user action.
- [API keys on Linux without a keyring] → Refuse to store and explain; Ollama and Claude Code still
  work.
- [Provider terms for plans change] → Both connections are separate transports that can be removed
  without touching the others.
- [One large pull request is hard to review] → Commit per task group with its own tests, so the PR
  reads as a sequence of coherent commits.
- [Text-search highlight anchoring breaks if the PDF changes] → Unmatched highlights are listed as
  "not found on page" in the reader instead of being dropped.

## Migration Plan

No data migration. New settings fields get defaults through the existing settings validation.
Rollback is removing the feature code; files already written stay valid Markdown, PDFs and JSON
Canvas files.
- [Block resolution differs from what the user sees in live preview] → Use the same parser tree the
  live preview uses and cover lists, headings, fences and tables with tests.

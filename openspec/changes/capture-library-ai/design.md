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
Use `pdfjs-dist` with its worker bundled by Vite, reading bytes through an existing read-file IPC
that returns a buffer for Vault-relative paths only. Alternative: Chromium's built-in PDF viewer
in a `<webview>`. Rejected because it gives no access to text selection coordinates for
highlights and no theme control.

### Highlights live only in the companion note
Each highlight is a Markdown block: `> quote` followed by a `[p. N](copper://pdf?path=..&page=N)`
link and an optional comment line. The reader parses the companion note to draw highlights by
searching the quoted text on that page. Alternative: a sidecar JSON with coordinates. Rejected:
it duplicates state and breaks the "Markdown is the source of truth" rule. Trade-off: a highlight
whose text appears twice on a page highlights the first match. Store an occurrence index in the
link query (`&n=2`) to disambiguate.

### Companion note discovery through frontmatter
Companion notes carry `type: library-item` and `source: <vault-relative path or URL>`. The search
index adds a `source` column so the reader finds its note by query. Renames through Copper update
`source`; external renames are found again by filename fallback, then flagged.

### Network fetches in the main process
One module handles clipping and link summaries with Electron `net`. Limits: http and https only,
no private or loopback addresses unless the user enables it for Ollama, 10 second timeout, 5 MB
HTML and 50 MB PDF caps, redirects capped at 5. Extraction uses `@mozilla/readability` on a
`linkedom` document and `turndown` for Markdown, then strips scripts and remote images. Images are
downloaded as attachments.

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
A provider interface with two implementations:
- **Anthropic** via `@anthropic-ai/sdk` in the main process, default model `claude-opus-5-6` with
  adaptive thinking and streaming. The model is editable in settings. Settings note that this
  model needs 30-day data retention on the user's account; under zero data retention, users pick
  `claude-opus-5-5`. Check `stop_reason` for `refusal` and show it as an error, without
  fallbacks, because the request is the user's own.
- **Ollama** via its native HTTP API at a user-provided local URL.

Stable system prompts per action are cached with `cache_control`. Output streams to the renderer
through an IPC event channel with a cancel command. Alternative: one OpenAI-compatible client for
both. Rejected: it is not the supported way to call Claude and loses refusal handling.

### Secrets through safeStorage
Keys are encrypted with Electron `safeStorage` and written to a file in app data. The renderer
only receives `hasKey: boolean`. If `safeStorage.isEncryptionAvailable()` is false (some Linux
setups without a keyring), saving is refused, as the spec requires.

### Provenance format
Assistant output ends each section with a `Sources:` line of wiki links (`[[note]]`, Journal entry
links, or PDF page links). Inputs are numbered when sent to the model and the model must cite
numbers. Copper maps the numbers back to links and drops uncited claims' citations rather than
inventing them.

### Recap routines while running
Routines are stored in settings (time, cadence, scope, output folder). A scheduler in the main
process checks every minute and at launch, and writes a recap only if no recap for that period
exists, found by `type: recap` and `period` frontmatter. Missed routines run once at next launch.
This resolves the proposal's open question: no running when closed.

### Saved searches in session state
Saved searches are per-Vault session state (name, query, order, pinned), like Tasks collections,
never written into Markdown. Counts come from the index query.

### Canvas
In-house renderer on a transformed DOM layer (cards are React components, edges SVG). Read and
write JSON Canvas 1.0 with unknown fields preserved. Behind an Experimental setting.

### Design refinements through tokens
Add tokens in both palette files for every theme: `--radius-card` (12px), `--radius-pill`
(999px), `--font-meta` (mono caps label: `ui-monospace`, 10.5px, `letter-spacing: .06em`,
uppercase) and a `--timeline-rail` color. The Journal gets a timeline rail with entry dots and
pill day dividers. Reduced
transparency and high-contrast settings keep solid surfaces. No new palette is added, and the
42px top bar is unchanged.

## Risks / Trade-offs

- [Bundle size grows with pdf.js and readability] → Load each lazily on first use.
- [Fetching arbitrary URLs from the main process] → http(s) only, private address block, size and
  redirect caps, no cookies, content sanitized before writing.
- [AI output may be wrong] → Output is marked AI generated, cites sources and is inserted only on
  user action.
- [API keys on Linux without a keyring] → Refuse to store and explain; Ollama still works.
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

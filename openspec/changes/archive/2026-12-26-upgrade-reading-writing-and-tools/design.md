# Design

## Context

See `proposal.md` for motivation. Three facts shape the approach:

- Reading mode renders with markdown-it in `src/reader/render.ts`. The editor draws widgets over Markdown with CodeMirror. Boards and Journal have renderers of their own. Notes therefore need shared parsing for new syntax, not four copies.
- The renderer has no file access. Each new read or write is a validated command in `command-contract.ts` and `electron/main/handlers.ts`, with a mock in `src/preview/mock-desktop.ts`.
- Markdown files are the only source of truth. Everything in the index can be rebuilt.

## Goals / Non-Goals

**Goals:**
- One implementation each for diagrams, formulas, wiki targets and calculations.
- Every write keeps revision checks and one undo step.
- Work that a note does not need is not loaded: diagrams, formulas and the map stay in lazy chunks.

**Non-Goals:**
- A new Markdown dialect. Only syntax that other note apps already read is added.
- Moving Journal or boards to the reading mode renderer.

## Decisions

### Note syntax lives in `shared/note-syntax.ts`
Markdown-it rules for wiki links, embeds, highlights, comments, block ids and the allowed tags are a plugin that reading mode and exports share. Raw HTML stays off. The allowed tags (`kbd`, `sub`, `sup`, `br`, `mark`) are parsed as inline tokens without attributes, so sanitizing does not widen. Alternative: turn HTML on and rely on the sanitizer. Rejected because style, layout and links would then need a policy of their own.

### Outside changes are found by comparing blocks
The reader keeps the text of its rendered top level blocks. After a reload the longest common prefix and suffix, then a set comparison of the middle, give changed blocks. The place is kept by the heading and the offset below it. The view moves only when one group changed and it is off screen. Changes made in Copper itself are not tinted.

### Diagrams and formulas are one module
`src/features/diagrams/` renders Mermaid with colors read from the current theme, caches by source and theme, and returns the error text. The editor and reading mode both use it. The last drawing stays in the widget while the source has an error.

### Tables are edited in the widget
A cell becomes editable in the table widget and writes only its own range in the document. Structure commands rewrite the table text in one transaction, from pure functions in `shared/table-edit.ts`. Alternative: a nested editor for each cell. Rejected as too heavy for large tables.

### Embeds load through the preview reader
`![[Note]]`, `![[Note#Heading]]` and `![[Note#^id]]` resolve with the existing link resolution. Depth is limited to three and a note already on the path shows a link in place of its content.

### Paragraph links write a marker
Picking a paragraph adds ` ^id` to it with a revision check, through the main process, and then inserts the link. Nothing is written when the paragraph already has an id. Ids are six random letters or digits.

### Link map uses the index and a small layout of its own
The `links` table already has resolved targets. A command returns nodes and edges for visible notes. The layout is a few lines of force simulation on typed arrays, drawn on a canvas, with a list of the same notes for keyboard and screen reader use. Alternative: a graph library. Rejected because the need is small and the result has to follow Copper's themes.

### Calculation blocks are fenced code
A block is a fence named `calc`. Only what the person typed is saved, except that a currency line stores the rate it used as `@ rate`, so its answer never changes later. `shared/calculate.ts` keeps its strict grammar: a line with a word it does not know has no answer. `total` and `average` read lines above up to a blank line or heading and never count other totals.

### Currency rates come from the central bank feed
The main process downloads the daily reference rates of the European Central Bank when the setting is on, at most twice a day, and keeps them with their date. Without rates a conversion shows no answer. No text from notes is sent.

### Questions become formulas
A line that starts with `?` is sent only when the person asks for it, to the assistant provider they already chose, with the lines above it. The reply must parse as a formula. It is saved after the question as `? question = formula`.

### Exact search scans, normal search stays indexed
Match case and whole word filter indexed candidates in the stored text. Regular expressions run over stored bodies in a worker with a time limit, so a slow pattern cannot block the app. Results carry line and heading. Boards are stored in the full text table with their path.

### Focus plans extend the timer
`focus.json` gains optional `presets`, `preset` and `automatic` fields. A timer remembers its step. The classic Pomodoro stays the default and older files load unchanged. Automatic focus is off by default because focus time counts in totals.

### Board export draws the visible nodes
PNG and SVG use `html-to-image`, already in use for reading mode, on the board viewport fitted to its content. The clipboard keeps cards as JSON Canvas text, so cards can be pasted between boards.

### Accent color is a validated setting
A hex color overrides the accent variables. Copper adjusts it for the current theme until text on it and text in it reach a contrast of 4.5 to 1.

## Risks / Trade-offs

- [Drawing many diagrams slows typing] -> Render only visible blocks, debounce and cache.
- [A cell edit damages a table] -> Pure functions with round trip tests, one transaction, undo restores the text.
- [Rename of a property touches many notes] -> Preview the count, check revisions per file, report failures and offer undo.
- [A marked image is used in a way the scan misses] -> Look in notes, boards, sketches, Journal and tasks, list files first and use the system Trash.
- [An encrypted PDF password leaks] -> Keep it in memory only, never in settings or logs.
- [A pattern search never ends] -> Stop the worker after two seconds and say so.

## Migration Plan

The index schema version increases and rebuilds from files. Settings and `focus.json` gain optional fields with defaults. Going back to an older version ignores the new fields. Notes need no migration.

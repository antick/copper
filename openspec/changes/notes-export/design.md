# Design

## Context

`src/reader/render.ts` already renders Markdown with markdown-it, KaTeX, footnotes, emoji and
highlight.js, sanitizes it with DOMPurify, and can turn Mermaid blocks into SVG images. The
reader's PDF path (`electron/main/reader-pdf.ts`) prints the sender window and relies on print
CSS to hide the app chrome. The production CSP blocks `fetch`, so blob URLs cannot be read back.

## Goals / Non-Goals

**Goals:** one export pipeline for PDF and HTML, files that open anywhere without Copper, and a
PDF renderer that cannot run note content or reach the app.

**Non-Goals:** changing the reader's existing Share menu, page size or margin settings.

## Decisions

1. **Build a standalone HTML document in the renderer.** The renderer already has the parser,
   the sanitizer and Vault image access. `buildNoteExport` strips front matter, converts wiki
   links to their visible text, renders with `renderDocument`, replaces Mermaid blocks with
   SVG images, keeps only KaTeX MathML (browsers render it natively, so no font files are
   needed), and inlines Vault images as `data:` URLs from `read_binary_file` bytes. Remote
   `https:` images keep their URL. Missing images keep their alt text. The document carries a
   small inline stylesheet and a restrictive CSP meta tag (no scripts).
   Alternative: render in the main process. Rejected: it would duplicate the renderer pipeline.
2. **One main-process command, `export_note { format, name, html }`.** The main process shows
   the save dialog, forces the extension, and writes the file. HTML is written as given. PDF
   is produced by loading the document from a temporary file into a hidden `BrowserWindow`
   with `javascript: false`, sandboxing, a private in-memory session that denies permissions
   and blocks every request other than the temporary file, `data:` and `https:` images, and
   no navigation or new windows. The temporary file is removed afterwards.
   Alternative: reuse `save_reader_pdf`. Rejected: it prints the main window.
3. **Export what the editor shows.** Before exporting, Copper flushes open documents; if a
   recovery draft remains (for example after a failed save) its contents are exported instead
   of the stale file.
4. **Feedback.** The editor pane shows a short status message for saved, canceled and failed
   exports in a polite live region.

## Risks / Trade-offs

- [Large images make large documents] The IPC payload limit is 32 MiB; Copper reports a clear
  error when the document exceeds it.
- [MathML rendering differs slightly from KaTeX HTML] Acceptable for portable output.
- [Remote images in PDFs need network access] Only `https:` images are allowed, matching the
  app CSP; nothing else can load.

## Migration Plan

No data migration. Removing the menu items and the command rolls the feature back.

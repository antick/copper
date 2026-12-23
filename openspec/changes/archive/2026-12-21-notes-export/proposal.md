# Proposal

## Why

Notes can only be exported from inside reading mode. That menu saves PDF by printing the whole
window under the name `Document.pdf`, and its HTML download depends on images that were already
loaded on screen. People who write in Copper need a direct, predictable way to hand a note to
someone who does not use Copper.

## What Changes

- Add **Export as PDF…** and **Export as HTML…** to the note's More file actions menu and to the
  command palette, available for Markdown notes in Notes mode without entering reading mode.
- Export the note's current content, including unsaved edits, as a standalone document: the note
  title as a heading, rendered Markdown, highlighted code, math, Mermaid diagrams, and Vault
  images embedded in the file. YAML front matter (properties) is not exported.
- Ask for the destination with the native save dialog, defaulting to the note name with the
  right extension. Report success, cancellation, and failure in the editor.
- Render PDFs in an isolated hidden window that runs no scripts and cannot reach the Vault or
  the app, instead of printing the main window.

Current behavior that stays: reading mode keeps its Share menu (copy formats, Save Markdown,
Save HTML, Save PNG, Save PDF, Print) for Vault notes and standalone files.

Non-goals: Word/DOCX export, exporting folders or several notes at once, resolving wiki-link
targets into hyperlinks between exported files, and print layout settings.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `notes-workspace`: adds a note export requirement.

## Impact

- Renderer: editor pane menu, app shell commands, command registry, a new export module that
  reuses the reader's Markdown renderer.
- Main process: a new validated `export_note` IPC command with a save dialog and an isolated
  PDF renderer.
- No change to Vault files, session data, or the search index.

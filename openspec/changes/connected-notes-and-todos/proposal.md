# Proposal

## Why

Notes link to each other, but finding, checking and following those links still takes extra steps.
Earlier versions of a note exist in Git without a way to read them, and checkboxes written in notes
are only visible by opening each note.

## Current behavior

- `Ctrl+K` lists commands, `Ctrl+P` lists notes, and neither can be used with the arrow keys.
- Links open with a modifier click. Nothing shows what is behind a link first.
- Callouts and tables are drawn in reading mode only.
- Backlinks list linked notes. A note that names another without a link is not listed.
- Git shows uncommitted changes, not earlier versions.
- Checkboxes work in the note that holds them. Quick capture saves Journal entries only.

## What Changes

- **One palette**: commands, notes and text matches in groups, with full keyboard use and a way to
  create a note from the query.
- **Link previews** when the pointer rests on a link to a note.
- **Tables and callouts** drawn while writing, and Markdown shown where the cursor is.
- **Unlinked mentions** beside backlinks, linked one note at a time or all at once.
- **Version history** for a note from the Vault's Git commits, with restore and undo.
- **To-dos**: a view in Notes with the checkboxes of every note by due date.
- **Typed shortcuts** for due date, priority and labels in a new issue's title.
- **Capture** to a note or an issue as well as Journal.
- Calmer note list, issue toolbar and issue marks, and Undo after an issue changes status.

Non-goals: a graph of notes, scheduled commits, recurring to-dos, reminders, and note to-dos as
cards on issue boards.

## Capabilities

### Modified Capabilities

- `commands`: One palette.
- `markdown-editor`: Link previews, tables and callouts.
- `properties-backlinks`: Unlinked mentions.
- `git-integration`: Version history.
- `search-index`: Note to-dos.
- `notes-workspace`: To-dos view and note list details.
- `tasks`: Typed shortcuts, status undo and toolbar.
- `journal`: Capture destinations.

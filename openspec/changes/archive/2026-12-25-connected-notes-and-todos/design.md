# Design

## Palette

`Ctrl+K` and `Ctrl+P` open the same list. They differ in which group comes first. Titles are matched
in the renderer. Text matches come from the search index after a short pause. A leading `>` keeps
commands only. The Vault search dialog stays, because it saves searches.

## Editor

- A table is a block replacement with a real `table` element. The cursor inside it, or a click on a
  cell, shows its Markdown. Callouts keep their text and only get line styles, so nothing in them
  is ever hidden from the cursor.
- Link previews read the note through the existing file command and draw it with the shared
  Markdown renderer. They don't load remote images.

## Unlinked mentions

The index finds notes that contain the title as a phrase. The main process then checks each file and
skips frontmatter, code, existing links and addresses. Linking writes the file with its revision, so
a note that changed in between is left alone and reported.

## Version history

`git log --follow` gives commits with the name the file had in each one. Reading runs only for a
Vault whose Git use the user has allowed, takes a full commit id, and never changes the repository.
Restoring saves the old text as a normal edit with a revision check. It makes no commit.

## To-dos

- The index gets a `note_todos` table. The schema version goes up, so the index is rebuilt once.
- Due dates and priorities are written as `[due:: 2026-12-31]` and `[priority:: high]`, which other
  Markdown apps read too. No new file or frontmatter is added.
- A change names the line number and the text it expects. If the line moved, the nearest line with
  the same text is used. If there is none, nothing is written.
- AGENTS.md keeps All issues as the only built-in destination in Tasks. To-dos belong to notes, so
  the view is in the Notes sidebar and never on issue boards.

## Typed shortcuts

Only words at the end of a title count, so "Fix the today view" stays as written. Each found value
shows as a chip that can be turned back into text.

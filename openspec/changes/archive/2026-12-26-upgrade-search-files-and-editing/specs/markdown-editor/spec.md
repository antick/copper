## ADDED Requirements

### Requirement: Several cursors

The editor SHALL accept several cursors and selections, added with Alt and a click, above or below with the keyboard, or at the next match of a word. The status bar SHALL show how many there are, and Escape SHALL leave one.

#### Scenario: Type in two places

- **WHEN** the user types with two cursors
- **THEN** the text appears at both, and one undo removes it from both

### Requirement: Shortcuts that the user chooses

The user SHALL be able to change, turn off and reset the shortcut of each command of the app and the editor, SHALL see which command loses a key, and SHALL see all working keys on one sheet. Vim keys SHALL be available as an option.

#### Scenario: Key already used

- **WHEN** the user gives "New note" the key of "Save"
- **THEN** "New note" uses it, "Save" has none, and the page says so

#### Scenario: Open editor

- **WHEN** the key of a format changes while a note is open
- **THEN** the new key works in that note at once

### Requirement: One part of a note

The user SHALL be able to show only a section, a list item or chosen lines, with the headings above them as a way back. The hidden text SHALL stay in the note. Folds SHALL still be there when the note opens again, and the user SHALL be able to fold to a heading level.

#### Scenario: Zoom into a section

- **WHEN** the user zooms into a section and selects everything
- **THEN** only the text of that section is selected

#### Scenario: Folds after a restart

- **WHEN** the user folds a section and opens the note again later
- **THEN** the section is folded, also when text above it changed

### Requirement: Source and result together

The user SHALL be able to see the Markdown of a note beside its result. The result SHALL follow the text and the place of the editor.

#### Scenario: Scroll

- **WHEN** the user scrolls the Markdown
- **THEN** the result shows the same part

### Requirement: Work with table cells

The user SHALL be able to drag rows and columns, move them with keys, select several cells, and copy, clear and paste them. Cells from a spreadsheet SHALL go into the cells of the table, and the table SHALL grow for them.

#### Scenario: Paste a larger range

- **WHEN** the user pastes three rows into the last row of a table
- **THEN** the table gets two more rows

### Requirement: Note check

The user SHALL be able to check a note for broken links, missing pictures, headings that skip a level, footnotes without text, and Markdown that does not work, SHALL go to each place, and SHALL correct mistakes that have one clear correction.

#### Scenario: Correct a to-do

- **WHEN** a line starts with `-[ ]`
- **THEN** the check offers to add the missing space

### Requirement: Move parts of notes

The user SHALL be able to move a section or selected text to a new note or another note, split a note at its headings, and merge a note into another one. Relative links SHALL keep their targets. After a merge, links to the old note SHALL lead to the new one and the old note SHALL be in Archive.

#### Scenario: Section to a new note

- **WHEN** the user moves a section to a new note
- **THEN** a link to that note takes its place

#### Scenario: Note changed meanwhile

- **WHEN** the note changes while the name is asked for
- **THEN** no text is taken away and Copper says so

### Requirement: Callouts that close

A callout with `-` after its type SHALL start closed and one with `+` SHALL start open, in the editor, in reading mode and in exports. Opening one SHALL NOT change the note.

#### Scenario: Closed callout

- **WHEN** a note holds `> [!tip]- Title`
- **THEN** only the title shows until the user opens it

### Requirement: Link and picture tools

A click on a link SHALL offer to open, edit, copy and remove it. An address that is pasted over words SHALL make them a link. A picture SHALL have a menu to view, copy, resize, describe and remove it.

#### Scenario: Paste an address over words

- **WHEN** the user selects a word and pastes a web address
- **THEN** the word becomes a link to it

### Requirement: Text commands

The editor SHALL offer commands to highlight text, clear formatting, change letter case, select, copy and delete blocks and sentences, and copy text as Markdown, plain text or HTML. Tab SHALL move list items in and out and leave other text to the page. Selected text SHALL show a bar with formats, which the user can turn off.

#### Scenario: Tab in plain text

- **WHEN** the user presses Tab in a paragraph
- **THEN** the focus moves on and the text stays

### Requirement: Formula editor

The user SHALL be able to write and change formulas the way they look, with their LaTeX beside them.

#### Scenario: Change a formula

- **WHEN** the cursor is in a formula and the user opens the editor
- **THEN** the formula is there, and saving changes only that formula

### Requirement: Help while writing

The editor SHALL offer emoji after a colon and two letters, SHALL show a footnote when the pointer rests on its number, SHALL show the color that inline code names, and SHALL show an example of each block in the `/` menu. Reading mode SHALL close code longer than 30 lines, with a button for the rest.

#### Scenario: Time of day

- **WHEN** the user types `10:30`
- **THEN** no emoji are offered

### Requirement: Comments, versions and cuts in the Vault

Comments on passages, other versions of a phrase, and text that the user moved to the cuts SHALL be saved in the Vault beside the notes, SHALL follow renamed notes, and SHALL NOT change the Markdown of the note. Comments SHALL show in the margin. Comments from earlier Copper versions SHALL move into the Vault.

#### Scenario: Other computer

- **WHEN** a synced Vault brings a new comment and the user returns to Copper
- **THEN** the comment shows in the open note

#### Scenario: Removed on another computer

- **WHEN** the last comment or cut of a note was removed on another computer while Copper was closed
- **THEN** Copper removes its copy at the next start and does not write it to the Vault again

#### Scenario: Comment in another window

- **WHEN** the user comments on a note in a window of its own and returns to the main window
- **THEN** both windows show the comment and it is in the Vault

#### Scenario: Damaged file

- **WHEN** the file with the comments of a note cannot be read
- **THEN** Copper keeps its copy of these comments

#### Scenario: Another version of a phrase

- **WHEN** the user writes another version of a phrase and then picks the first one
- **THEN** the first text is in the note again and the second one is kept

#### Scenario: Cuts

- **WHEN** the user moves a paragraph to the cuts
- **THEN** it leaves the note, and one click puts it at the cursor

### Requirement: Writing checks without AI

The user SHALL be able to check a note for long sentences, repeated words and, in English, passive voice, fillers, adverbs and hard words, without sending text anywhere.

#### Scenario: Code

- **WHEN** a note holds a long code block
- **THEN** the check says nothing about it

## MODIFIED Requirements

### Requirement: Quiet writing

The system SHALL offer a mode that shows only the note being written, fades everything but the
current sentence or paragraph, keeps the cursor in the middle of the screen while typing, and ends
with Escape. Text SHALL fade more the further it is from the current line.

#### Scenario: Leave

- **WHEN** the user presses Escape and no menu or search in the note is open
- **THEN** the normal window comes back with the cursor where it was

#### Scenario: Far from the cursor

- **WHEN** a line is many lines away from the current one
- **THEN** it is fainter than a line near the cursor

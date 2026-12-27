# Boards and sketches

## Purpose
Gives users two kinds of drawing in their Vault: boards that arrange cards connected by arrows,
stored as open JSON Canvas files, and freeform sketches drawn with Excalidraw, stored as
`.excalidraw` files.

## Requirements

### Requirement: Board and sketch files

The system SHALL store each board as a `.canvas` file using JSON Canvas 1.0 and each sketch as an
`.excalidraw` file using Excalidraw's JSON format, list both in the file tree and the note list, and
open them in their own views.

#### Scenario: Create a board or sketch

- **WHEN** the user chooses New board or New sketch from the command palette or a folder's menu
- **THEN** Copper writes an empty, valid file with a unique name in that folder and opens it

#### Scenario: Invalid file

- **WHEN** a board or sketch file cannot be parsed
- **THEN** Copper shows the reason, opens nothing for editing and never overwrites the file

#### Scenario: Unknown fields kept

- **WHEN** a board written by another app has fields Copper does not use
- **THEN** saving the board keeps those fields

### Requirement: Board canvas

The system SHALL show a board as an infinite canvas with pan, zoom, fit to content and a minimap.

#### Scenario: Navigate a large board

- **WHEN** the user scrolls, pinches or drags the background
- **THEN** the board pans and zooms, and the minimap shows the visible area

### Requirement: Board cards

The system SHALL let the user add text cards, sticky notes, shapes, and cards for Vault notes, PDFs,
images and web links, and move, resize, recolor and delete them.

#### Scenario: Add a note card

- **WHEN** the user adds a Vault note to the board
- **THEN** a file card shows the note's title and opening it opens the note beside the board

#### Scenario: Add an image or PDF card

- **WHEN** the user adds an image or PDF from the Vault
- **THEN** the card shows the image or the PDF's name and opening it opens the file

#### Scenario: Edit a text card

- **WHEN** the user double-clicks a text card or sticky note
- **THEN** its Markdown text can be edited in place and is shown formatted afterwards

#### Scenario: Use the keyboard

- **WHEN** a card, group or arrow has the focus and the user presses Enter
- **THEN** it opens for writing, or a file or link card opens its target, and the focus returns to it
  after Escape or the end of the edit

#### Scenario: Links in a card

- **WHEN** the user follows a link in a card's text or note preview
- **THEN** a Vault file opens beside the board, a web link opens in the browser, and a footnote or
  heading link leaves the board as it is

#### Scenario: New text card

- **WHEN** the user adds a text card, sticky note or shape
- **THEN** it is ready to type in

#### Scenario: Image comes back

- **WHEN** a card says its image is not found and the image appears in the Vault
- **THEN** the card shows the image without opening the board again

#### Scenario: Referenced file renamed

- **WHEN** a file on a board is renamed through Copper
- **THEN** the board's file card points to the new path

### Requirement: Board arrows

The system SHALL let the user connect cards with arrows, label them and delete them.

#### Scenario: Connect two cards

- **WHEN** the user drags from one card's handle to another card
- **THEN** an arrow is saved as a JSON Canvas edge with its sides and an optional label

### Requirement: Board groups

The system SHALL let the user frame cards in labelled groups that move together.

#### Scenario: Move a group

- **WHEN** the user drags a group or moves it with the arrow keys
- **THEN** the cards inside it move with it

### Requirement: Board drawing

The system SHALL let the user draw freehand strokes on a board with a pen tool and erase them.

#### Scenario: Draw a stroke

- **WHEN** the user draws with the pen tool
- **THEN** a smooth pressure-aware stroke is shown and saved in the board file in a Copper field that
  other JSON Canvas apps ignore

#### Scenario: Interrupted eraser

- **WHEN** the system takes the pointer away while the user erases strokes
- **THEN** the strokes erased so far stay erased in the file, as one undo step

### Requirement: Sketches

The system SHALL open `.excalidraw` files in an embedded Excalidraw editor that follows the app's
light or dark theme, uses fonts bundled with Copper and makes no network requests.

#### Scenario: Draw a sketch

- **WHEN** the user draws shapes, arrows, text or freehand lines in a sketch
- **THEN** the drawing is saved to the `.excalidraw` file and can be opened by Excalidraw

#### Scenario: Link on a shape

- **WHEN** the user clicks the link icon of a shape with a web link
- **THEN** the link opens in the browser

#### Scenario: Shape library

- **WHEN** the user adds shapes to the sketch library and closes the sketch or Copper
- **THEN** every sketch still offers those shapes, and they are stored outside the Vault

#### Scenario: Online libraries

- **WHEN** the user opens the sketch library
- **THEN** Copper offers no link to online libraries and no way to publish shapes, and sends no local
  path to a website

#### Scenario: Web embeds

- **WHEN** the user drops a link to a video or another web page on a sketch
- **THEN** Copper creates no embedded page, because sketches load nothing from the network

### Requirement: Drawing saves

The system SHALL save board and sketch changes with a debounced, revision-checked save, and undo
and redo SHALL work inside each view.

#### Scenario: External change

- **WHEN** the file changes on disk while the user edits it
- **THEN** Copper keeps the user's changes, reports the conflict and does not overwrite the file,
  and nothing on a board can be edited, undone or redone until the user resolves it

#### Scenario: Keeping the drawing fails

- **WHEN** the user keeps their drawing after an external change and that save fails
- **THEN** Copper shows the reason and offers the same choice again

#### Scenario: External change without unsaved edits

- **WHEN** an open board or sketch changes on disk, or through a rename, and nothing is unsaved
- **THEN** the view shows the new contents

#### Scenario: Drawing closed before it could be saved

- **WHEN** a save fails or conflicts and the view or Copper is closed
- **THEN** the unsaved drawing is kept as a draft and offered when the file is opened again, even if
  the file can no longer be read

#### Scenario: Closed while typing

- **WHEN** the board closes or reloads while a card's text or a label is being typed
- **THEN** the typed text is kept, and the whole edit is one undo step

#### Scenario: Only opened

- **WHEN** the user opens a sketch and changes nothing
- **THEN** Copper does not write the file, whichever app made it

#### Scenario: Rename with unsaved edits

- **WHEN** an open drawing has edits that can't be saved and the user renames a file
- **THEN** the rename does not start and the edits are kept

### Requirement: Board from an outline

The system SHALL make a new board from the nested list in the open note. Each item SHALL become a card
with an arrow from its parent, laid out without overlaps.

#### Scenario: Nested list

- **WHEN** the user chooses New board from outline in a note with a nested list
- **THEN** a board opens beside the note's other files, and the note does not change

#### Scenario: No list

- **WHEN** the note has no list
- **THEN** Copper says so and makes no file

#### Scenario: Large outline

- **WHEN** the outline has more items than a board from an outline can have
- **THEN** Copper says so and makes no file

### Requirement: Copy, paste and duplicate

The user SHALL be able to copy, cut, paste and duplicate cards with the arrows between them, in one board and between boards, as one undo step.

#### Scenario: Copy two connected cards

- **WHEN** two cards with an arrow are pasted
- **THEN** both copies have ids of their own and an arrow between them

#### Scenario: Text from another app

- **WHEN** plain text is pasted on a board
- **THEN** it becomes a text card

### Requirement: Snap and align

Boards SHALL offer snapping to the grid and SHALL show guides when a moved card lines up with another.

#### Scenario: Off by choice

- **WHEN** the user turns snapping off
- **THEN** cards move freely and the choice is kept

### Requirement: Board as a picture

The user SHALL be able to export a board as PNG or SVG and copy it as an image, with all cards and without controls.

#### Scenario: Large board

- **WHEN** part of the board is off screen
- **THEN** the picture still shows all cards

#### Scenario: Cancel

- **WHEN** the user cancels the save dialog
- **THEN** no file is written and the board stays the same

### Requirement: Mind map keys

With one card selected, Tab SHALL add a connected card and Shift+Enter SHALL add a card beside it with the same parent. The new card SHALL be ready for typing.

#### Scenario: Build a branch

- **WHEN** the user selects a card, presses Tab, types and presses Escape
- **THEN** a connected card with that text exists and is selected

#### Scenario: Leave the board

- **WHEN** no card is selected and the user presses Tab
- **THEN** focus moves to the next control

### Requirement: Sketches in notes

Copper SHALL open and save drawings in `.excalidraw.md` files, plain or packed, SHALL keep the other text of the note, and SHALL list the words of the drawing in the note.

#### Scenario: Change a drawing

- **WHEN** the user changes a drawing in a note that also holds text
- **THEN** the drawing is saved in the same form and the text stays

#### Scenario: Written text that looks like a part of the note

- **WHEN** a text in the drawing holds code, headings or `%%`
- **THEN** every change is saved, the drawing opens again and its words are listed once

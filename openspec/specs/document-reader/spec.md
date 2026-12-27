# Document reader

## Purpose

Read standalone files and Vault notes with the same navigation and export controls.

## Requirements

### Requirement: Standalone files
Copper SHALL open Markdown without initializing a Vault and protect external edits.

#### Scenario: Another editor saves
- **WHEN** a file changes during a local edit
- **THEN** Copper refuses stale saves and retains the draft

#### Scenario: Second launch
- **WHEN** another Markdown file opens
- **THEN** the viewer offers both documents in tabs without changing the workspace

### Requirement: Reading tools
Copper SHALL provide rendered Markdown, heading navigation, reading preferences, statistics and sharing for standalone and Vault documents.

#### Scenario: Read a note
- **WHEN** the reader jumps to a heading and exports a document
- **THEN** the original file remains unchanged

### Requirement: Find folded text
Reader Find SHALL search folded passages.

#### Scenario: A match inside nested folds
- **WHEN** the only matching passage is inside a folded child and parent
- **THEN** Find reveals the passage and leaves unrelated sections folded

### Requirement: Note syntax in reading mode

Reading mode SHALL show wiki links as links with their label, highlighted text as a highlight, sized image embeds as images, and the tags kbd, sub, sup, br and mark. It SHALL hide comments between double percent signs and block ids. Other HTML SHALL stay text.

#### Scenario: Follow a wiki link

- **WHEN** a note contains `[[Alfama guide|the guide]]` and the reader chooses it
- **THEN** the link reads `the guide` and opens the note

#### Scenario: Syntax in code

- **WHEN** the same syntax is in inline or fenced code
- **THEN** it is shown as written

#### Scenario: Unsafe HTML

- **WHEN** a note contains a script or a tag with attributes
- **THEN** it is shown as text and does nothing

#### Scenario: Hidden comment

- **WHEN** a note contains a comment between double percent signs
- **THEN** the comment is not shown, found or exported

### Requirement: Outside changes while reading

When a file changes outside Copper, reading mode SHALL keep the section being read, tint the changed blocks for a short time, and show a single group of changes that is off screen. With reduced motion the tint SHALL not animate.

#### Scenario: Text added above

- **WHEN** another program adds a paragraph above the section being read
- **THEN** the same section stays at the same place on screen

#### Scenario: Change off screen

- **WHEN** one paragraph changes above or below the visible part
- **THEN** the view moves to it and tints it

#### Scenario: Change in view or scattered

- **WHEN** the change is visible, or several distant blocks changed
- **THEN** the view does not move

### Requirement: Find with all matches

Find in reading mode SHALL mark all matches, show the current match and the count, and go to the next and previous match, ignoring case and accents. It SHALL move the view only when the match is off screen.

#### Scenario: Step through matches

- **WHEN** the reader types a word with 12 matches and presses Enter three times
- **THEN** the count reads 3 of 12 and Shift+Enter goes back

#### Scenario: No matches

- **WHEN** nothing matches
- **THEN** the count says so and the view stays

#### Scenario: Hidden diagram code

- **WHEN** a word is also in the code of a drawn diagram
- **THEN** that match counts only while the code is shown

### Requirement: Diagrams and code

Diagrams SHALL use the colors of the theme, explain a mistake above their source, and offer copying the source and switching to it. Code blocks SHALL offer line numbers as a preference that copying leaves out.

#### Scenario: Dark theme

- **WHEN** a diagram is shown in a dark theme
- **THEN** its shapes, lines and text use that theme and change with it

#### Scenario: Mistake in a diagram

- **WHEN** a diagram cannot be drawn
- **THEN** its source stays visible with the reason above it

### Requirement: Images and wide content

Reading mode SHALL offer copying a picture, and SHALL fade the edge of tables, code and diagrams that can be scrolled sideways.

#### Scenario: Copy a picture

- **WHEN** the reader chooses Copy on a Vault image
- **THEN** the picture is on the clipboard

### Requirement: Text size and headings by keyboard

Reading mode SHALL change only the text size with Ctrl or Command and plus, minus or zero and show the size, and SHALL go to the previous or next heading with the arrow keys in the outline.

#### Scenario: Zoom the text

- **WHEN** the reader presses Ctrl and plus
- **THEN** the text grows, the controls stay the same and the new size shows for a moment

### Requirement: Properties in single files

A file opened outside a Vault SHALL show its properties in a section that can be collapsed, and SHALL remember that choice.

#### Scenario: File with properties

- **WHEN** a file with a title and tags opens
- **THEN** both are listed above the text

### Requirement: Tables and trees for data files

CSV and TSV files SHALL open as a table that the user can sort, filter and edit, and an edit SHALL leave the other cells of the file as they are written. Copper SHALL find the sign between the cells, also with commas in numbers, and the user SHALL be able to choose another one. JSON and YAML files SHALL offer a tree with a search. Each file SHALL also open as text, and Copper SHALL remember the choice for each file type.

#### Scenario: Table in another encoding

- **WHEN** the user opens a CSV file that is not UTF-8
- **THEN** the table is read-only and offers to convert the file

#### Scenario: Edit one cell

- **WHEN** the user changes one cell of a file with quoted cells
- **THEN** only that cell changes in the file

#### Scenario: Sort

- **WHEN** the user sorts a column
- **THEN** the rows on screen change place and the file stays as it is

#### Scenario: Filter with the keyboard

- **WHEN** a filter hides the current cell and the user presses Tab
- **THEN** the keyboard reaches a cell that is on screen

#### Scenario: Search a tree for a group

- **WHEN** the user searches a JSON or YAML tree for the name of a group
- **THEN** the tree shows the group closed, and the user can open it and see all of it

#### Scenario: Long number

- **WHEN** a JSON or YAML file has an ID with 19 digits
- **THEN** the tree shows and finds the digits of the file

#### Scenario: Broken file

- **WHEN** a JSON file cannot be read
- **THEN** the tree says why and the text stays available

### Requirement: Sound, video and pictures

Copper SHALL play sound and video files of the Vault with a choice of speed, and SHALL read them in parts. Pictures, also SVG, SHALL open in a viewer with zoom, dragging and the next and previous picture of the folder.

#### Scenario: Long recording

- **WHEN** the user jumps to the middle of a long recording
- **THEN** playing goes on from there without reading the whole file

#### Scenario: Unsupported format

- **WHEN** the computer cannot play a file
- **THEN** Copper says so and offers another app

### Requirement: Files inside notes

A line with only `![[file]]` SHALL show a PDF page, board, sketch, table, data file, sound or video in the note, with a link to the file. `#page=3` SHALL choose the page of a PDF.

#### Scenario: Board in a note

- **WHEN** a note holds `![[Plan.canvas]]`
- **THEN** the note shows a picture of the board and a button that opens it

#### Scenario: Missing file

- **WHEN** the file does not exist
- **THEN** the note says so and nothing is created

### Requirement: File previews in the tree

The file tree SHALL show the start of a file after the pointer rests on its row, and SHALL close the preview when the pointer leaves.

#### Scenario: Rest on a picture

- **WHEN** the pointer rests on a picture file
- **THEN** the picture shows beside the tree

### Requirement: More export formats

The user SHALL be able to export a note, a folder or a combined page as PDF, HTML, Word, ePub or a website. Pictures, diagrams and formulas SHALL be in the exported file. Word files SHALL have real headings, lists, tables and links, and numbered lists SHALL start at the number in the note. A website SHALL have one page for each note, the same list of pages on all of them, and working links between them. A website SHALL go into a new folder and SHALL NOT replace a file.

#### Scenario: Leave the export dialog

- **WHEN** the user closes the dialog that a menu of a folder or a note opened
- **THEN** the keyboard focus goes back to that folder or menu button

#### Scenario: Links in a website or book

- **WHEN** a note in a website or an ePub links to another note in it
- **THEN** the link opens the page or chapter of that note, also from text of a third note that is shown there

#### Scenario: Link to a heading in a website or book

- **WHEN** the link names a heading of the other note
- **THEN** it opens the page at that heading, or at its top when the heading is not there

#### Scenario: Link to a note that is not exported

- **WHEN** a note in a website or an ePub links to a note or file outside it
- **THEN** the words of the link stay as text

#### Scenario: Characters that a book can't hold

- **WHEN** a note with invisible control characters, as text from a PDF can have, becomes an ePub
- **THEN** the characters are left out and every chapter can be read

#### Scenario: Size of a picture

- **WHEN** a picture has a width in the note
- **THEN** it has that width in a Word file too, unless the page is narrower

#### Scenario: Contents list

- **WHEN** the user exports one note with a contents list
- **THEN** the document starts with links to its headings

### Requirement: Export styles

The user SHALL be able to choose a page, a manuscript or a book style, and SHALL see the first notes in that style before the export. Copper SHALL remember the style.

#### Scenario: Preview

- **WHEN** the user chooses the book style
- **THEN** the preview changes and no file is written

### Requirement: Column summary

A CSV table SHALL show for each column its kind, values, empty cells, different values, smallest, largest and, for numbers, average and spread.

#### Scenario: Numbers and text

- **WHEN** a column holds numbers and one word
- **THEN** the summary says how many cells are not numbers

### Requirement: Clean up a table

The user SHALL be able to remove repeated rows, trim spaces and split a column. Copper SHALL show what changes first, SHALL change the file only after the user agrees, and SHALL undo it in one step. Other cells SHALL stay as they are written.

#### Scenario: Repeated rows

- **WHEN** two rows are the same
- **THEN** the later one is marked, and removed only after the user agrees

#### Scenario: Split a column

- **WHEN** the user splits a column at a comma
- **THEN** new columns stand beside it and rows with fewer parts get empty cells

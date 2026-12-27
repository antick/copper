## ADDED Requirements

### Requirement: Tables and trees for data files

CSV and TSV files SHALL open as a table that the user can sort, filter and edit, and an edit SHALL leave the other cells of the file as they are written. JSON and YAML files SHALL offer a tree with a search. Each file SHALL also open as text, and Copper SHALL remember the choice for each file type.

#### Scenario: Edit one cell

- **WHEN** the user changes one cell of a file with quoted cells
- **THEN** only that cell changes in the file

#### Scenario: Sort

- **WHEN** the user sorts a column
- **THEN** the rows on screen change place and the file stays as it is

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

The user SHALL be able to export a note, a folder or a combined page as PDF, HTML, Word, ePub or a website. Pictures, diagrams and formulas SHALL be in the exported file. Word files SHALL have real headings, lists, tables and links. A website SHALL have one page for each note, the same list of pages on all of them, and working links between them. A website SHALL go into a new folder and SHALL NOT replace a file.

#### Scenario: Links in a website

- **WHEN** an exported note links to another exported note
- **THEN** the link opens the page of that note

#### Scenario: Link to a note that is not exported

- **WHEN** an exported note links to a note outside the export
- **THEN** the words of the link stay as text

#### Scenario: Contents list

- **WHEN** the user exports one note with a contents list
- **THEN** the document starts with links to its headings

### Requirement: Export styles

The user SHALL be able to choose a page, a manuscript or a book style, and SHALL see the first notes in that style before the export. Copper SHALL remember the style.

#### Scenario: Preview

- **WHEN** the user chooses the book style
- **THEN** the preview changes and no file is written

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

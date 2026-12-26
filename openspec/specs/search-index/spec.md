# Search and index

## Purpose

Copper maintains a derived SQLite full-text index outside the vault for fast note search while note content remains Markdown files inside the folder the user chose.

## Requirements

### Requirement: Vault search

The system SHALL answer note search queries with `search_vault`, optionally scoped to a folder, using the derived index rather than scanning the whole vault on each keystroke.

#### Scenario: Global search dialog

- **WHEN** the user submits a query in the vault search dialog
- **THEN** the renderer invokes `search_vault` and displays ranked matches from the index

### Requirement: Note listing

The system SHALL list notes for a folder with `list_notes` to populate note list panes from indexed metadata.

#### Scenario: Note list pane

- **WHEN** the user selects a folder in Notes
- **THEN** the note list loads entries via `list_notes` for that folder path

### Requirement: Index maintenance

The system SHALL rebuild or update the index with `rebuild_vault_index`, `index_open_vault`, `index_file_path`, and `remove_indexed_file` when vault content changes.

#### Scenario: Rebuild after large import

- **WHEN** the user triggers a full reindex for the vault
- **THEN** the main process runs `rebuild_vault_index` and subsequent searches use the refreshed index

### Requirement: Index location

The system SHALL store the SQLite index in application data keyed by vault id, not inside the vault directory tree.

#### Scenario: Vault folder stays portable

- **WHEN** the user copies only their vault folder to another machine
- **THEN** note files remain intact and the index is recreated in local app data on that machine

### Requirement: Journal entries in the index

The system SHALL index Journal entry files with their tags, pinned and archived state, and SHALL keep them out of Notes search results, note lists and the file tree.

#### Scenario: Search notes

- **WHEN** the user searches notes for a word that appears only in a Journal entry
- **THEN** Notes search returns no result for that entry

#### Scenario: Schema upgrade

- **WHEN** a Vault indexed by an older Copper version is opened
- **THEN** the index is rebuilt automatically and Journal entries already on disk appear in the timeline

### Requirement: Note to-dos in the index

The system SHALL index the checkboxes of notes with their line, and SHALL keep them current as notes
are added, edited and deleted. Checkboxes in code, properties, task boards, issues and Journal
entries SHALL NOT be indexed.

#### Scenario: Schema upgrade

- **WHEN** a Vault indexed by an older version is opened
- **THEN** the index is rebuilt and the to-dos in existing notes appear

### Requirement: First image of a note

The system SHALL index the first image in a note that is a file in the Vault, for use in note lists.

#### Scenario: Image outside the Vault

- **WHEN** a note shows an image from the web or from outside the Vault
- **THEN** that image is not used

### Requirement: Exact search options

Vault search SHALL offer match case, whole word and regular expression. A wrong expression SHALL be explained, and one that takes too long SHALL be stopped with a message.

#### Scenario: Whole word

- **WHEN** the user searches for `art` with whole word on
- **THEN** notes that only contain `party` are not listed

#### Scenario: Slow expression

- **WHEN** an expression takes longer than the limit
- **THEN** the search stops, says so and Copper stays usable

### Requirement: Several results for one note

Vault search SHALL list the matches of a note with their heading and line, and SHALL open the note at the chosen match.

#### Scenario: Three matches

- **WHEN** a note contains the word on three lines
- **THEN** three results are shown below the note, and the rest behind a count when there are many

#### Scenario: More matches than fit

- **WHEN** the user chooses the count of a note with very many matches
- **THEN** its other matches are listed, and a count that opens the note says how many are still left out

### Requirement: Words on boards

Vault search SHALL find the text of cards, groups and arrows on boards and open the board.

#### Scenario: Sticky note

- **WHEN** a sticky note says call the hotel and the user searches for hotel
- **THEN** the board is listed with that text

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

### Requirement: Words narrow a search

A search SHALL list only notes that hold every word of the query, best match first, and SHALL offer notes with any word when nothing holds them all. Words SHALL match their other forms, the synonyms of the Vault, and text in languages that write without spaces.

#### Scenario: Two words

- **WHEN** the user searches for `call hotel`
- **THEN** only notes with both words are listed

#### Scenario: Nothing holds every word

- **WHEN** no note holds every word
- **THEN** the search says so and offers "Match any word"

#### Scenario: Language without spaces

- **WHEN** the user searches for a word inside Chinese, Japanese or Thai text
- **THEN** the note is found

#### Scenario: Synonym

- **WHEN** the user sets `car` and `auto` as synonyms and searches for `car`
- **THEN** notes with `auto` are listed too

### Requirement: Search filters

A search SHALL accept filters for tag, folder, name, heading, property, links, content and dates, SHALL accept `-` to leave notes out and `OR` between groups, and SHALL treat a filter that it cannot read as plain text and tell the user. A filter builder SHALL edit the same text as the search field. The words of a search with one heading filter SHALL be under that heading, in the search window and in every list.

#### Scenario: Filters together

- **WHEN** the user searches for `tag:work -folder:Archive changed:7d`
- **THEN** only notes with that tag, outside that folder and changed in the last seven days are listed

#### Scenario: Builder

- **WHEN** the user adds a condition in the filter builder
- **THEN** the search field shows the matching filter text

#### Scenario: Unknown filter

- **WHEN** the query holds a filter that Copper cannot read
- **THEN** the text is searched as words and a hint names it

### Requirement: Results as one page

The system SHALL show the passages of all results on one page, in the order of the results, with a link to each place.

#### Scenario: Read the results

- **WHEN** the user picks "Read as page"
- **THEN** the page shows each note with its matching passages

### Requirement: Vault tags

The system SHALL list the tags of the Vault as a tree with counts, SHALL open a search when the user clicks a tag, and SHALL rename a tag in every note with one undo. Tags inside code SHALL stay as they are.

#### Scenario: Rename a tag with children

- **WHEN** the user renames `work` to `job`
- **THEN** `#work/plan` becomes `#job/plan` in text and properties, and undo restores every note

#### Scenario: Note changed after the rename

- **WHEN** a note changed after the rename and the user picks undo
- **THEN** that note stays as it is and Copper names it

### Requirement: Text of PDFs

Vault search SHALL find words in PDFs and name the page of each match. Opening a match SHALL show that page with the words marked. Reading PDFs SHALL NOT delay the search of notes, and hidden folders SHALL stay out.

#### Scenario: Text after an abbreviation

- **WHEN** the user searches a PDF for the exact text "Fig. 3"
- **THEN** the result names the page and shows the text

#### Scenario: Word across two lines

- **WHEN** a line of a PDF ends inside a Chinese or Japanese word
- **THEN** a search for the word finds the page

#### Scenario: Match on page 8

- **WHEN** the user searches for words on page 8 of a PDF
- **THEN** the result names page 8 and opens there

#### Scenario: Changed PDF

- **WHEN** another program replaces a PDF
- **THEN** the results follow the new text

#### Scenario: Damaged or protected PDF

- **WHEN** a PDF cannot be read
- **THEN** notes are still found and the PDF is still listed by name

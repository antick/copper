## ADDED Requirements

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

A search SHALL accept filters for tag, folder, name, heading, property, links, content and dates, SHALL accept `-` to leave notes out and `OR` between groups, and SHALL treat a filter that it cannot read as plain text and tell the user. A filter builder SHALL edit the same text as the search field.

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

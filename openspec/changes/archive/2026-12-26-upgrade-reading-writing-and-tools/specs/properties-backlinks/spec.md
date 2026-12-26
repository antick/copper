# Properties and backlinks

## ADDED Requirements

### Requirement: Embedded notes

A line with only `![[Note]]`, `![[Note#Heading]]` or `![[Note#^id]]` SHALL show that note, section or paragraph in reading mode and live preview, with a link to its source, and SHALL follow changes of the source.

#### Scenario: Source changes

- **WHEN** the source note is saved
- **THEN** the embed shows the new text

#### Scenario: Notes that embed each other

- **WHEN** two notes embed each other
- **THEN** the second level shows a link and nothing repeats without end

#### Scenario: Missing part

- **WHEN** the note or section does not exist
- **THEN** the embed says what is missing and the text of the note stays

### Requirement: Links to paragraphs

Typing two opening round brackets SHALL offer paragraphs of the Vault by their text. Choosing one SHALL insert a link to it and add a block id to that paragraph when it has none.

#### Scenario: Paragraph without an id

- **WHEN** the user chooses a paragraph without an id
- **THEN** only that line gains an id and the link opens at it

#### Scenario: Paragraph changed meanwhile

- **WHEN** the paragraph changed on disk since it was listed
- **THEN** nothing is written and the user is told

### Requirement: Properties page

Copper SHALL list all property names in the Vault with their number of notes and their values, and SHALL open the notes with a value.

#### Scenario: Open a value

- **WHEN** the user chooses the value planning of status
- **THEN** the notes with that value are shown

### Requirement: Rename a property

Renaming a property SHALL show how many notes change, change its name in each note without other changes, report notes that failed, and offer undo.

#### Scenario: Name taken in a note

- **WHEN** a note already has the new name
- **THEN** that note is not changed and is reported

#### Scenario: Note changed meanwhile

- **WHEN** a note changes on disk during the rename
- **THEN** that note is not overwritten and is reported


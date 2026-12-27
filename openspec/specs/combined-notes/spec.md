# combined-notes Specification

## Purpose
Let the user write and order a long document that is made of several notes, each in its own file.

## Requirements

### Requirement: Several notes on one page

A note with the property `combined: true` SHALL show the notes that its list links to as one page, in the order of the list. Each note SHALL be edited in place and SHALL be saved in its own file. The list itself SHALL stay plain Markdown and SHALL be one click away.

#### Scenario: Write across notes

- **WHEN** the user presses the down arrow at the end of one note on the page
- **THEN** the cursor goes to the start of the next note

#### Scenario: Save

- **WHEN** the user types in the second note of the page
- **THEN** only the file of the second note changes

#### Scenario: Many notes

- **WHEN** the list has many notes
- **THEN** the editor of a note starts only when the note is almost visible

### Requirement: Start a combined page

The user SHALL be able to make a combined page from a folder and from selected files. Notes with the same name SHALL be linked with their folder.

#### Scenario: From a folder

- **WHEN** the user chooses Write as one page for a folder
- **THEN** a new note lists the notes of that folder and opens as one page

#### Scenario: Signs in a name

- **WHEN** a note or its folder has `#`, `|` or square brackets in its name, such as "C# basics"
- **THEN** the list has a Markdown link to it, and the page shows the note

### Requirement: Linked outline

The page SHALL show its list as an outline with the number of words of each note and of all notes. The user SHALL be able to reorder, indent, add and remove entries by dragging, with buttons and with Alt and the arrow keys. An entry without a link SHALL be a plan that can become a note. These changes SHALL NOT rename, move or delete a note.

#### Scenario: Move a part

- **WHEN** the user moves an entry that has entries under it
- **THEN** they move together and no file gets another name

#### Scenario: Plan becomes a note

- **WHEN** the user chooses Create the note for a planned entry
- **THEN** Copper makes the note beside the list and links the entry to it

#### Scenario: Remove an entry

- **WHEN** the user takes a note off the page
- **THEN** the note stays in the Vault

### Requirement: Export a combined page

The user SHALL be able to export the page as one PDF or HTML document in the order of the list.

#### Scenario: Planned entries

- **WHEN** the list has entries without a note
- **THEN** the export leaves them out

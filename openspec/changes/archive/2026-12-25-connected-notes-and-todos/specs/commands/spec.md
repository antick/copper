## ADDED Requirements

### Requirement: One palette for notes and commands

The system SHALL list commands, notes by title, notes by text and a way to create a note in one
palette. The command shortcut SHALL put commands first and quick open SHALL put notes first.

#### Scenario: Keyboard only

- **WHEN** the user moves with the arrow keys and presses Enter
- **THEN** the highlighted item runs, and the list wraps at both ends

#### Scenario: Text matches

- **WHEN** the query matches the text of a note but not its title
- **THEN** the note is listed with the words around the match, and a note is never listed twice

#### Scenario: Older results

- **WHEN** results for an earlier query arrive after the query changed
- **THEN** they are not shown

#### Scenario: Create a note

- **WHEN** the user chooses to create a note from the query
- **THEN** a new note with that name opens, and an existing note is never replaced

#### Scenario: Only commands

- **WHEN** the query starts with `>`
- **THEN** only commands are listed

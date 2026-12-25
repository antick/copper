## ADDED Requirements

### Requirement: To-dos view

The system SHALL show the checkboxes of all notes in Notes, as Today with overdue ones first,
Upcoming by day, All by note and Done. To-dos SHALL NOT appear on issue boards.

#### Scenario: Check a to-do

- **WHEN** the user checks a to-do
- **THEN** only that line of the note changes, and Undo is offered

#### Scenario: The line moved

- **WHEN** lines were added above the to-do since the list was read
- **THEN** the nearest line with the same text changes

#### Scenario: The line is gone

- **WHEN** no line has that text any more
- **THEN** nothing is written, the reason is shown and the list is read again

#### Scenario: Turn into an issue

- **WHEN** the user turns a to-do into an issue
- **THEN** the issue takes its text, date, priority and tags, and the line becomes a link to the issue

#### Scenario: Open in note

- **WHEN** the user opens a to-do
- **THEN** its note opens at that line

### Requirement: Details in the note list

The system SHALL show the folder, change time, tags, first image and to-do progress of notes in the
note list, and the words of the note without Markdown marks.

#### Scenario: Title said twice

- **WHEN** a note starts with a heading that says its file name
- **THEN** the file name above the note is small, and can still be used to rename it

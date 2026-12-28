# note-review Specification

## Purpose
Define how notes come back for review at growing intervals, how the answers set the next day, and what stays on the computer.

## Requirements

### Requirement: Review notes

The user SHALL be able to add a note to review. When it is due, Copper SHALL show its title first and its text on request, and the answers Forgot, Hard, Good and Easy SHALL set the next day. It SHALL work without AI and offline.

#### Scenario: Old note in a large Vault

- **WHEN** a note is due that is older than most of thousands of notes
- **THEN** Copper shows its title and not the name of its file

#### Scenario: Remembered

- **WHEN** the user answers Good
- **THEN** the note comes back after a longer time than before

#### Scenario: Forgotten

- **WHEN** the user answers Forgot
- **THEN** the note comes back on the next day

#### Scenario: Renamed note

- **WHEN** a note under review is renamed in Copper
- **THEN** its schedule stays

#### Scenario: Renamed on one computer and answered on another

- **WHEN** one computer renames a note and another one answers it before a sync
- **THEN** the note has its new name and the new day

#### Scenario: Added on one computer and renamed on another

- **WHEN** one computer adds a note to review and another one renames the note or its folder before a sync
- **THEN** the note is under review with its new name

#### Scenario: A deleted day and the next one

- **WHEN** one computer adds a daily note to review and another one deletes it and creates the note of another day before a sync
- **THEN** the note of the other day is not under review

#### Scenario: Note in a hidden folder

- **WHEN** the folder of a note under review is hidden
- **THEN** the note is not shown or counted, and its schedule stays

### Requirement: Review entry

Notes SHALL show To review in the sidebar when a note is under review, with the number that is due.

#### Scenario: First note

- **WHEN** the user adds the first note to review
- **THEN** To review appears in the sidebar

### Requirement: Question from AI

The user SHALL be able to turn on a question about each note. It SHALL be off by default, SHALL obey the notes kept from AI and SHALL NOT hold up the review.

#### Scenario: Note kept from AI

- **WHEN** a note in review is kept from AI
- **THEN** no request is sent and the title shows

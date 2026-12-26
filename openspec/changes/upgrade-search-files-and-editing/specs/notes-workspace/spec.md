## ADDED Requirements

### Requirement: Live lists in notes

A `query` code block SHALL show the notes that match its search and SHALL stay current as notes change. A saved list SHALL be savable as a note that holds such a block. Exports SHALL hold the results as plain content.

#### Scenario: List of open work

- **WHEN** a note holds a `query` block with `tag:work has:todo`
- **THEN** the note shows the matching notes and updates after another note gains that tag

#### Scenario: Saved list as a note

- **WHEN** the user picks "Save as note" on a saved list
- **THEN** a note with the same live list opens

### Requirement: Random note

The system SHALL offer a command that opens a random note.

#### Scenario: Open one

- **WHEN** the user runs "Open random note"
- **THEN** a note other than the open one opens, when the Vault has more than one

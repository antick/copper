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

### Requirement: Questions in templates

A template SHALL be able to ask questions, with free text or a choice, and SHALL keep or leave out parts by the answers. Copper SHALL ask each question once and SHALL create nothing when the user cancels.

#### Scenario: Choice

- **WHEN** a template holds `{{ask:Status|draft,done}}` and `{{if Status = done}}`
- **THEN** Copper offers both values and keeps that part only for `done`

### Requirement: Daily notes

The user SHALL be able to open the note of today with one command and go to the daily note before or after it. The folder, the name with parts of the date, and the template SHALL be settings. Copper SHALL make a daily note only when it does not exist.

#### Scenario: First time today

- **WHEN** the user opens the note of today and it does not exist
- **THEN** Copper makes it from the template and opens it

#### Scenario: Second time today

- **WHEN** the user opens the note of today again
- **THEN** the same note opens and its text stays

### Requirement: Private mode

The user SHALL be able to blur the text of notes with one shortcut. Only the sentence with the cursor or the selected text SHALL stay readable, and a name in a list while the pointer is on it. The mode SHALL NOT change a file.

#### Scenario: Turn on

- **WHEN** the user turns on private mode
- **THEN** all text but the current sentence is blurred until the user turns it off

### Requirement: Daily word goal

The user SHALL be able to set a number of words for each day. The status bar SHALL then show the words added today and the number of days in a row with the goal reached. The count SHALL stay on this computer.

#### Scenario: No goal

- **WHEN** the goal is 0
- **THEN** the status bar shows no goal

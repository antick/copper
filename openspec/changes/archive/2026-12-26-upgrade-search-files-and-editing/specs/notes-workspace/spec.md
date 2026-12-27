## ADDED Requirements

### Requirement: Live lists in notes

A `query` code block SHALL show the notes that match its search and SHALL stay current as notes change. A saved list SHALL be savable as a note that holds such a block. Exports SHALL hold the results as plain content.

#### Scenario: List of open work

- **WHEN** a note holds a `query` block with `tag:work has:todo`
- **THEN** the note shows the matching notes and updates after another note gains that tag

#### Scenario: Export of to-dos

- **WHEN** the user exports a note with a list of to-dos
- **THEN** the export holds the same to-dos in the same order as the list on screen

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

#### Scenario: Several windows

- **WHEN** the user turns private mode on or off in one window
- **THEN** it changes in every window with notes

### Requirement: Daily word goal

The user SHALL be able to set a number of words for each day. The status bar SHALL then show the words added today and the number of days in a row with the goal reached. The count SHALL stay on this computer.

#### Scenario: No goal

- **WHEN** the goal is 0
- **THEN** the status bar shows no goal

### Requirement: Getting started note

The user SHALL be able to open a short tour as an ordinary note with to-dos. Copper SHALL offer it once in an empty Vault and SHALL NOT create it without being asked.

#### Scenario: Empty Vault

- **WHEN** the user opens a Vault without notes for the first time
- **THEN** a message offers the tour and no file is made yet

### Requirement: Recordings

The user SHALL be able to record sound in a note, pause it, and put it in the note as an attachment. A recording that runs while its note closes SHALL be saved. Only the main window SHALL get the microphone, and no window SHALL get a camera.

#### Scenario: Stop

- **WHEN** the user stops a recording
- **THEN** the sound is in the attachments folder and plays in the note

### Requirement: Fact cards

A `card` block SHALL show the properties of its note, or of a note it names, as a small card with a picture, in the editor, in reading mode and in exports. The block SHALL be able to choose the properties to show.

#### Scenario: Card of another note

- **WHEN** a block names another note
- **THEN** the card shows the properties of that note and opens it with a click

### Requirement: Page that was clipped before

Before a page is clipped, Copper SHALL say when a note from the same address is in the Vault and SHALL offer to open it. The user SHALL still be able to clip the page again.

#### Scenario: Same page with another ending

- **WHEN** the address differs only in words that count visits
- **THEN** Copper knows the page again

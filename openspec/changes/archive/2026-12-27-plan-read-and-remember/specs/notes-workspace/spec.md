## ADDED Requirements

### Requirement: Week page

Copper SHALL show the daily notes of a week on one page where each day can be edited. A day without a note SHALL get one only when the user writes.

#### Scenario: Look at an empty week

- **WHEN** the user opens next week and leaves
- **THEN** no file is added

#### Scenario: Write in an empty day

- **WHEN** the user writes on Wednesday
- **THEN** the note of that day is created from the daily template

### Requirement: Template for each folder

The user SHALL be able to choose a template for a folder. New notes there and in folders below without their own template SHALL start from it.

#### Scenario: New note in a folder

- **WHEN** the user adds a note in Meetings, which uses the template Meeting
- **THEN** the note starts with the filled template

#### Scenario: Template is gone

- **WHEN** the template was deleted
- **THEN** an empty note is added and Copper says why

### Requirement: Cards

Folders and saved views SHALL offer cards beside list, table and board. A card SHALL show the first picture, title, start of the text and tags, and SHALL work with the keyboard.

#### Scenario: Note without a picture

- **WHEN** a note has no picture
- **THEN** its card shows more text and no empty space

### Requirement: Recordings as text

Copper SHALL turn a recording in a note into text on this computer after a one-time download that the user agrees to. Each part SHALL carry its time, which plays the recording from there. Progress SHALL be shown and the work can be stopped.

#### Scenario: Offline

- **WHEN** the model is there and the computer has no network
- **THEN** the text is still made

#### Scenario: Stopped download

- **WHEN** the user stops the download
- **THEN** no part of it is used later

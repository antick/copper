# Notes workspace

## ADDED Requirements

### Requirement: Recent tab switcher

Holding Ctrl and pressing Tab SHALL show the open tabs, most recently used first. Releasing Ctrl SHALL open the chosen tab and Escape SHALL cancel. Notes passed over SHALL NOT be loaded.

#### Scenario: Back and forth

- **WHEN** the user presses Ctrl+Tab once and releases
- **THEN** the previously used tab opens

### Requirement: Tabs with the same name

Tabs with the same file name SHALL show the shortest folder path that tells them apart.

#### Scenario: Two README files

- **WHEN** `api/README.md` and `web/README.md` are open
- **THEN** the tabs also show `api` and `web`

### Requirement: Close and reopen tabs

Notes SHALL close a tab with the middle button, close the other tabs or the tabs to the right, and reopen the last closed tabs in order. A tab with unsaved text SHALL be saved first.

#### Scenario: Reopen

- **WHEN** the user closes a tab and chooses Reopen closed tab
- **THEN** the note opens again at its place among the tabs

#### Scenario: Note was deleted

- **WHEN** the closed note no longer exists
- **THEN** the next closed note is opened

### Requirement: Choose where quick open puts a note

Quick open SHALL open the chosen note, open it in a new kept tab with Ctrl or Command and Enter, or to the side with Alt and Enter, and SHALL show these keys.

#### Scenario: To the side

- **WHEN** the user presses Alt+Enter on a note
- **THEN** the note opens in the pane beside the current one

### Requirement: Unused images

Copper SHALL list images that no note, board, sketch, Journal entry or issue uses, with their size, and SHALL move chosen ones to the system Trash after confirmation.

#### Scenario: Used on a board

- **WHEN** an image is only on a board
- **THEN** it is not listed

#### Scenario: Used after the list was made

- **WHEN** a note starts using a listed image before the user confirms
- **THEN** that image is kept and the user is told


## ADDED Requirements

### Requirement: Typed shortcuts in issue titles

The system SHALL read a due date, a priority from `!` to `!!!!` and `#labels` at the end of a new
issue's title, show what it read, and leave those words out of the title.

#### Scenario: Words inside the title

- **WHEN** such words are not at the end, as in "Fix the today view"
- **THEN** the title stays as written

#### Scenario: Keep the words

- **WHEN** the user dismisses a value that was read
- **THEN** its words stay in the title

#### Scenario: Value set in the form

- **WHEN** the user also picks a due date or priority in the form
- **THEN** the picked value is used

### Requirement: Undo a status change

The system SHALL offer Undo after the status of one or more issues changes, and Undo SHALL restore
the status and the place in the column.

#### Scenario: Part of the change failed

- **WHEN** some of the issues could not change
- **THEN** Undo covers only the ones that did

### Requirement: Filter and Display controls

The system SHALL offer one Filter menu and one Display menu for grouping, order and visible
properties above issues.

#### Scenario: Several display choices

- **WHEN** the user picks a grouping
- **THEN** the menu stays open for the next choice

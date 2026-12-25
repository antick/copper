## ADDED Requirements

### Requirement: Format bar

The system SHALL show a bar with formatting controls over the bottom of the note being edited, and
SHALL let the user turn it off for all notes.

#### Scenario: Format the selection

- **WHEN** the user clicks a format with text selected
- **THEN** the text gets the format, stays selected and the note keeps the focus, and another click
  removes the format

#### Scenario: Formats at the cursor

- **WHEN** the cursor moves into formatted text, a list, a task, a quote or a heading
- **THEN** the bar shows that format as on

#### Scenario: Keyboard

- **WHEN** the bar has the focus
- **THEN** the arrow keys move between its controls and Escape returns to the note

#### Scenario: Out of the way

- **WHEN** the note is in reading mode or quiet writing, or another pane has the focus
- **THEN** the bar is not shown, and while it is shown it does not cover the line being written

#### Scenario: Locked note

- **WHEN** the note can't be edited
- **THEN** the controls change nothing

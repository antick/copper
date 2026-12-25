## ADDED Requirements

### Requirement: Link previews

The system SHALL show the title, folder and start of a linked note while the pointer rests on its
link in the editor.

#### Scenario: Link to a heading

- **WHEN** the link names a heading of the note
- **THEN** the preview starts at that heading

#### Scenario: Nothing to show

- **WHEN** the link leads nowhere or to a web address
- **THEN** no preview appears

#### Scenario: Private by default

- **WHEN** the linked note has images or links
- **THEN** the preview loads and opens none of them

### Requirement: Tables while writing

The system SHALL draw Markdown tables in live preview and show their Markdown while the cursor is in
them. The file SHALL NOT change by drawing.

#### Scenario: Edit a cell

- **WHEN** the user clicks a cell
- **THEN** the Markdown shows with the cursor in that cell

#### Scenario: Reach a table by keyboard

- **WHEN** the cursor is on the line beside a table and the user presses the arrow key toward it
- **THEN** the cursor goes into the table

#### Scenario: Tables in code

- **WHEN** a table is inside a code block or the properties
- **THEN** it stays as written

### Requirement: Callouts and quiet marks

The system SHALL style quotes and callouts, show wiki links by name, and show the due date and
priority of a to-do as labels. The line with the cursor SHALL show its Markdown.

#### Scenario: Callout

- **WHEN** a quote starts with a known type such as `[!warning]`
- **THEN** it has a color and a title in live preview and in reading mode

#### Scenario: Invalid date

- **WHEN** the due date of a to-do does not exist
- **THEN** it stays as written

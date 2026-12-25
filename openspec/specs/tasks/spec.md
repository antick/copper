# Tasks

## Purpose

Tasks provides issue and project tracking stored as Markdown under the vault, with list and board views, workflow statuses, and identifiers allocated by the main process from a configurable prefix.

## Requirements

### Requirement: Issue listing

The system SHALL list issues for a vault through `list_issues` and load a single issue through `get_issue` for detail and board surfaces.

#### Scenario: All issues view

- **WHEN** the user opens the All issues destination in Tasks
- **THEN** the renderer loads issues via `list_issues` and renders them in the issue table

### Requirement: Issue create and update

The system SHALL create issues with `create_issue` and update fields with `update_issue`, persisting title, status, priority, project, labels, due date, rank, and body in vault Markdown.

#### Scenario: Create issue

- **WHEN** the user creates an issue with a title in Tasks
- **THEN** the main process allocates storage and returns the new issue id

### Requirement: Board movement

The system SHALL move issues between workflow columns with `move_issue`, accepting optional ordering hints relative to sibling issues.

#### Scenario: Drag card on board

- **WHEN** the user moves an issue card to another status column
- **THEN** the renderer invokes `move_issue` with the target status and the board reflects the new column

### Requirement: Projects and workflow

The system SHALL manage projects with `list_projects`, `get_project`, and `update_project_workflow` so each project can define ordered workflow statuses used by the board.

#### Scenario: Custom workflow

- **WHEN** the user edits a project workflow in Tasks
- **THEN** the main process persists workflow statuses and the board columns follow that workflow

### Requirement: Issue id prefix

The system SHALL validate and normalize the issue id prefix from settings in the main process before allocating new issue filenames or ids.

#### Scenario: Prefix change for new issues

- **WHEN** the user changes `issueIdPrefix` in settings and creates a new issue
- **THEN** the main process applies the normalized prefix to the new issue without rewriting existing issue ids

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

### Requirement: Typed dates

The system SHALL save a date of an issue or project once it is complete, also when it is typed.

#### Scenario: Type a date

- **WHEN** the user types a date and presses Enter or leaves the field
- **THEN** it is saved once

#### Scenario: Half a date

- **WHEN** the user leaves the field with half a date, or presses Escape
- **THEN** the date that was there stays

#### Scenario: Remove the date

- **WHEN** the user clears the whole field and leaves it
- **THEN** the date is removed

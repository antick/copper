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

### Requirement: Repeating issues

An issue SHALL be able to repeat by day, week, month or year, counted from its dates or from the day it is done. Finishing it SHALL create the next issue once, with its dates moved, its checklist unticked and no comments. The rule SHALL be readable text in the file.

#### Scenario: Finish a repeating issue

- **WHEN** the user finishes an issue that repeats every month and is due on December 31
- **THEN** a new issue is due on January 31 and the finished one no longer repeats

#### Scenario: Finish late

- **WHEN** a repeating issue was planned after its due date and is finished
- **THEN** the next one is planned for its due date, not after it

#### Scenario: Finish, undo and finish again

- **WHEN** the user undoes the change and finishes the issue again
- **THEN** there is one next issue, not two

#### Scenario: Unknown rule

- **WHEN** a file holds a rule that Copper cannot read
- **THEN** the text stays in the file, and the issue says that it does not repeat

### Requirement: Finishing with a column

When a column is archived into a finished one, or its kind changes to a finished one, its open issues SHALL finish like any other: a repeat goes on in a new issue, and claims and questions end.

#### Scenario: Canceled work was done after all

- **WHEN** a repeating issue goes from Canceled to Done, also when its column changes
- **THEN** the next issue is added once

#### Scenario: Archive a column into Done

- **WHEN** the user archives a column with a weekly issue and moves its issues to Done
- **THEN** the issue is done and the next one is there once

### Requirement: Repeating to-dos

A to-do with `[repeat:: …]` SHALL get its next line when it is checked in Copper. The rule SHALL use the same words as issues.

#### Scenario: Check a weekly to-do

- **WHEN** the user checks `- [ ] Water the plants [due:: 2026-12-28] [repeat:: every week]`
- **THEN** an open to-do due on 2027-01-04 stands above the finished one

### Requirement: Sub-issues

An issue SHALL be able to have a parent. The list SHALL show sub-issues below their parent with a count of finished ones, and the user SHALL be able to fold them. A loop SHALL be refused.

#### Scenario: Open a related issue with unsent text

- **WHEN** the user opens another issue while a comment or the title of a sub-issue is not sent
- **THEN** the text stays with its own issue and is there when the user comes back

#### Scenario: Fold sub-issues

- **WHEN** the user folds a parent in the list
- **THEN** its sub-issues leave the list and the count stays

#### Scenario: Loop

- **WHEN** an issue gets one of its own sub-issues as its parent
- **THEN** Copper refuses and changes no file

#### Scenario: Parent is filtered out

- **WHEN** a filter shows a sub-issue but not its parent
- **THEN** the sub-issue shows as its own row

### Requirement: Blocked issues

An issue SHALL be able to wait for other issues. The issue SHALL show both directions, and lists SHALL mark an issue that waits for an open one. A loop SHALL be refused.

#### Scenario: Blocker is done

- **WHEN** the last open blocker is finished
- **THEN** the issue is no longer marked as blocked

#### Scenario: Blocker is gone

- **WHEN** the file of a blocker no longer exists
- **THEN** it does not block, and the issue names the missing id

### Requirement: Ready now

The user SHALL be able to show only issues that can be started: not finished, not in the backlog or in review, with no open blocker, not claimed and not waiting on the user.

#### Scenario: Hide blocked work

- **WHEN** the user turns on Ready now
- **THEN** issues with an open blocker leave the list and the board

### Requirement: Issue filters and saved views

The user SHALL be able to combine status, priority, label, project, due and planned filters, to save them with their order and grouping as a view, and to open, rename, reorder and remove views in the sidebar. Views SHALL be kept per Vault outside Markdown.

#### Scenario: Overdue

- **WHEN** the user filters by Overdue
- **THEN** finished issues are left out

#### Scenario: Save a view

- **WHEN** the user filters by a label and saves the view as Design
- **THEN** Design stands under Pinned and shows the same issues after a restart

#### Scenario: Save a view inside a project

- **WHEN** the user saves a view while a project is open
- **THEN** the view shows only issues of this project

#### Scenario: Label is gone

- **WHEN** a saved view names a label that no issue has
- **THEN** the view stays and shows an empty list

### Requirement: Planned date

An issue SHALL be able to have a planned day apart from its due date. A planned day that has passed SHALL count as today, SHALL say which day it was and SHALL NOT look overdue.

#### Scenario: Missed plan

- **WHEN** an issue was planned for yesterday and is due next week
- **THEN** it shows under Today without the look of overdue work

### Requirement: Project review

A project SHALL be able to have a review interval. Copper SHALL list projects whose review is due, with their open, ready and blocked issues, and marking one as reviewed SHALL set the next day. A project without an interval SHALL NOT be due.

#### Scenario: Mark as reviewed

- **WHEN** the user marks a project with an interval of two weeks as reviewed
- **THEN** it leaves the list and shows its next day two weeks later

#### Scenario: No next step

- **WHEN** a project has open issues and none is ready
- **THEN** the review says so

### Requirement: Descriptions changed by other programs

When another program changes the description of an issue or a project, Tasks SHALL show the new text, also when the item is open. Text of the user that is not saved yet SHALL stay.

#### Scenario: AI tool writes a description

- **WHEN** an AI tool changes the description of an open issue
- **THEN** the editor shows the new text, and typing goes on from there

### Requirement: Issue activity

Copper SHALL record who changed the status, priority, dates, labels, project, parent, blockers and repeat of an issue, and when. The issue SHALL show this history. A history that cannot be written SHALL NOT stop the change.

#### Scenario: Change by a program

- **WHEN** an AI tool changes the priority
- **THEN** the history names the tool, the old and the new priority

#### Scenario: Changes on two computers

- **WHEN** two computers change the same issue before they sync with Git
- **THEN** its history has the changes of both in the order of their times

### Requirement: More values in the capture line

The end of a new issue's title SHALL also accept a project as `::Name`, a planned day as `plan friday`, an estimate as `~45m` and a repeat as `every 2 weeks`. Each value SHALL be shown before saving and SHALL be able to stay as words. Quick capture SHALL accept the same.

#### Scenario: Unknown project

- **WHEN** the title ends with `::Garden` and no project has that name
- **THEN** the words stay in the title

#### Scenario: Several values

- **WHEN** the user types `Order paper ::Garden plan due friday ~45m every 2 weeks !!`
- **THEN** the issue Order paper has the project, due date, estimate, repeat and medium priority

#### Scenario: Project in the title of a form that has a project

- **WHEN** the form opens inside a project and the title names another one
- **THEN** the issue goes to the project in the title, unless the user picked one in the form
- **AND** the form shows the project and the status that are saved, and keeps the other values of the title

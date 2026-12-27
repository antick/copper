## ADDED Requirements

### Requirement: Repeating issues

An issue SHALL be able to repeat by day, week, month or year, counted from its dates or from the day it is done. Finishing it SHALL create the next issue once, with its dates moved, its checklist unticked and no comments. The rule SHALL be readable text in the file.

#### Scenario: Finish a repeating issue

- **WHEN** the user finishes an issue that repeats every month and is due on December 31
- **THEN** a new issue is due on January 31 and the finished one no longer repeats

#### Scenario: Finish, undo and finish again

- **WHEN** the user undoes the change and finishes the issue again
- **THEN** there is one next issue, not two

#### Scenario: Unknown rule

- **WHEN** a file holds a rule that Copper cannot read
- **THEN** the text stays in the file, and the issue says that it does not repeat

### Requirement: Repeating to-dos

A to-do with `[repeat:: …]` SHALL get its next line when it is checked in Copper. The rule SHALL use the same words as issues.

#### Scenario: Check a weekly to-do

- **WHEN** the user checks `- [ ] Water the plants [due:: 2026-12-28] [repeat:: every week]`
- **THEN** an open to-do due on 2027-01-04 stands above the finished one

### Requirement: Sub-issues

An issue SHALL be able to have a parent. The list SHALL show sub-issues below their parent with a count of finished ones, and the user SHALL be able to fold them. A loop SHALL be refused.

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

#### Scenario: Save a view

- **WHEN** the user filters by a label and saves the view as Design
- **THEN** Design stands under Pinned and shows the same issues after a restart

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

### Requirement: Issue activity

Copper SHALL record who changed the status, priority, dates, labels, project, parent, blockers and repeat of an issue, and when. The issue SHALL show this history. A history that cannot be written SHALL NOT stop the change.

#### Scenario: Change by a program

- **WHEN** an AI tool changes the priority
- **THEN** the history names the tool, the old and the new priority

### Requirement: More values in the capture line

The end of a new issue's title SHALL also accept a project as `::Name`, a planned day as `plan friday`, an estimate as `~45m` and a repeat as `every 2 weeks`. Each value SHALL be shown before saving and SHALL be able to stay as words. Quick capture SHALL accept the same.

#### Scenario: Unknown project

- **WHEN** the title ends with `::Garden` and no project has that name
- **THEN** the words stay in the title

#### Scenario: Several values

- **WHEN** the user types `Order paper ::Garden plan due friday ~45m every 2 weeks !!`
- **THEN** the issue Order paper has the project, due date, estimate, repeat and medium priority

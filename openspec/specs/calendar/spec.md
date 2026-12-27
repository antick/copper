# calendar Specification

## Purpose
Show everything with a date in one place, keep events in plain calendar files and remind the user of them.

## Requirements

### Requirement: One calendar

The system SHALL show events, issues with a due date, to-dos with a due date, time blocks and Journal entries in one calendar with a week view and a month view. The user SHALL be able to hide each kind and each calendar file. The view and the hidden kinds SHALL stay on this computer and SHALL NOT be written to Markdown.

#### Scenario: Hide a kind

- **WHEN** the user turns off Journal in the list of kinds
- **THEN** Journal entries leave the calendar until the user turns them on

### Requirement: Move items to another day

The user SHALL be able to drag an event, an issue, a to-do or a time block to another day, and SHALL be able to do the same with Alt and the arrow keys. The new date SHALL be saved in the file of the item. A Journal entry SHALL keep its day.

#### Scenario: Drag a to-do

- **WHEN** the user drags a to-do to another day
- **THEN** the due date changes in the line of that to-do and no other line changes

#### Scenario: Move with the keyboard

- **WHEN** the user presses Alt and the right arrow on an item in the month view
- **THEN** the item moves to the next day and keeps the focus

#### Scenario: Drag a later part of a long event

- **WHEN** an event from December 8 to 10 shows on three days and the user drags its part on December 10 to December 11
- **THEN** the event goes one day later, to December 9 to 11

### Requirement: Events in calendar files

Events SHALL be kept in `.ics` files in a folder that the user chooses. Copper SHALL support whole days, repeats with skipped and moved events, time zones, places, notes and reminders. A change SHALL keep the lines of the file that Copper does not know. A file that cannot be read SHALL be named and SHALL NOT hide the other calendars.

#### Scenario: One event of a series

- **WHEN** the user moves one event of a series
- **THEN** the other events of the series keep their times

#### Scenario: Series with a last day

- **WHEN** the user moves all events of a series that has a last day
- **THEN** the series keeps the same number of events, and a last day before the first event is refused

#### Scenario: Change without a new time

- **WHEN** the user changes the name or the reminder of a series and not its time
- **THEN** every event keeps its time, also in a series that is written in UTC

#### Scenario: Extra dates

- **WHEN** a file lists dates of an event beside its rule or without one
- **THEN** each date shows once, and all of them move when the user moves the series

#### Scenario: Clock change

- **WHEN** a weekly event in a time zone passes a clock change
- **THEN** it stays at the same local time of that zone

#### Scenario: Unknown lines

- **WHEN** the user changes an event that another app wrote with lines of its own
- **THEN** these lines stay in the file

#### Scenario: Zone with a name of its own

- **WHEN** a file names a time zone in its own way and describes its clock changes
- **THEN** Copper shows the events at the right local time

#### Scenario: Zone without a meaning

- **WHEN** a file names a time zone that nothing explains
- **THEN** the event shows the time as it is written and says that it can be wrong

#### Scenario: Repeating event in another app

- **WHEN** Copper saves an event in a named time zone
- **THEN** the file describes the clock changes of that zone

#### Scenario: Several calendars

- **WHEN** the user adds an event and the folder has several calendars
- **THEN** the dialog names the calendar, and the event is saved in that one

### Requirement: Calendar import and export

The user SHALL be able to import a `.ics` file and to export all events as one `.ics` file. An event that is imported again SHALL replace the earlier one.

#### Scenario: Import again

- **WHEN** the user imports a newer copy of the same calendar
- **THEN** its events change and no event is there twice

#### Scenario: Events without an id

- **WHEN** a file has events without a `UID`, and the user imports it or exports all events
- **THEN** each of them shows, is counted and is in the export, and importing the same file again adds none

#### Scenario: One zone name with two meanings

- **WHEN** two calendars use one name for time zones that differ, and they come together in one file
- **THEN** every event keeps its time

### Requirement: Notes of events

The user SHALL be able to create and open a note for an event. The note SHALL hold the id of the event as a property, so that the connection stays after the note moves or gets a new name. Links to notes in the text of an event SHALL open these notes.

#### Scenario: Note was moved

- **WHEN** the user moves the note of an event and opens the event again
- **THEN** the event still opens that note

#### Scenario: Two events with one name on one day

- **WHEN** the note of the first event exists and the user makes a note for the second
- **THEN** the second event gets a note of its own with a number in its name

### Requirement: Reminders

Copper SHALL show a notification at the reminder time of an event. The user SHALL be able to turn this off. The user SHALL also be able to set a time of day for one notification about work that is due or overdue, which SHALL be off at first. A click on a notification SHALL open the Today page.

#### Scenario: Computer was asleep

- **WHEN** the computer wakes less than an hour after a reminder time
- **THEN** the reminder shows once

#### Scenario: Asleep over midnight

- **WHEN** a reminder time is at 23:45 and the computer sleeps from 23:40 to 00:10
- **THEN** the reminder shows when the computer wakes

#### Scenario: Several things are due

- **WHEN** the chosen time comes and three issues or to-dos are due
- **THEN** one notification names them

#### Scenario: Hidden to-dos

- **WHEN** a to-do that is due is in a hidden folder or in a template
- **THEN** the notification leaves it out

#### Scenario: Vault that was closed

- **WHEN** the user closes the Vault
- **THEN** Copper does not open it again to remind about it

### Requirement: Today page

The system SHALL offer a page with the events and time blocks of today, due and overdue work, the next seven days and recent notes. The user SHALL be able to finish work and to open the note of today from it.

#### Scenario: Finish a to-do

- **WHEN** the user checks a to-do on the page
- **THEN** the to-do is done in its note and leaves the list

### Requirement: Arrange Today

The user SHALL be able to hide and reorder the sections of Today with the pointer and the keyboard. The choice SHALL be kept for the Vault.

#### Scenario: Hide a section

- **WHEN** the user hides Recent notes
- **THEN** it stays hidden after a restart and can be shown again

### Requirement: Work that needs the user on Today

Today SHALL show issues planned for today or before, notes to review, projects to review and what waits on the user, each only when it has something to show. An issue that is due or waits on the user SHALL NOT show under Planned too. Habits SHALL always have a section, because habits are added there.

#### Scenario: Nothing to review

- **WHEN** no note is due for review
- **THEN** Today has no empty section for it

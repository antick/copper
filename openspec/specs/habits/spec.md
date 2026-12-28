# habits Specification

## Purpose
Define habits that the user checks in on Today: when each one is due, its streak, how it is managed and how its days are kept in the Vault.

## Requirements

### Requirement: Habits

The user SHALL be able to add habits for each day, chosen weekdays, a number of times in a week or every few days, and check them in on Today. Copper SHALL show the streak and the last seven days. Habits SHALL be saved in `.copper/habits.json`.

#### Scenario: Check in

- **WHEN** the user checks a habit on Today
- **THEN** the day is marked and a second click takes it back

#### Scenario: Day off

- **WHEN** a habit is for Monday and Thursday and the user does nothing on Tuesday
- **THEN** the streak goes on

#### Scenario: Newer file

- **WHEN** another computer changed the file, also through a sync in this window
- **THEN** Copper keeps the newer file and shows it

### Requirement: Manage habits

The user SHALL be able to rename, change, reorder, archive and delete habits, and correct earlier days. Deleting SHALL ask first.

#### Scenario: Changes on two computers

- **WHEN** one computer renames or checks in a habit and another one moves or archives it before a sync
- **THEN** both changes stay

#### Scenario: Archive

- **WHEN** the user archives a habit
- **THEN** it leaves Today and its days are kept

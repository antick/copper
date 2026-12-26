## ADDED Requirements

### Requirement: Saves keep the form of a file

A save SHALL keep the permissions, line endings and byte order mark of a file, and SHALL write the file behind a symbolic link. New notes SHALL get the permissions that the user's other apps give new files.

#### Scenario: Shared folder

- **WHEN** the user edits a note that a group can read
- **THEN** the group can still read it

#### Scenario: Windows line endings

- **WHEN** the user adds a line to a note with Windows line endings
- **THEN** every line, also the new one, ends that way and Git shows one changed line

#### Scenario: Mixed line endings

- **WHEN** the user changes one line of a note that mixes line endings
- **THEN** the other lines keep their own

### Requirement: Rename letter case

The system SHALL rename a file or folder when only letter case changes, also on disks that ignore letter case, and SHALL NOT replace another file.

#### Scenario: Capital letter

- **WHEN** the user renames `plan.md` to `Plan.md`
- **THEN** the file is named `Plan.md` and links follow

### Requirement: Other text encodings

The system SHALL show text files that are not UTF-8 as read-only, with a guessed encoding that the user can change, and SHALL convert them to UTF-8 only on request.

#### Scenario: Old text file

- **WHEN** the user opens a Windows-1252 file
- **THEN** its letters show, typing is off and Copper offers to convert it

#### Scenario: Changed meanwhile

- **WHEN** another app changes the file before the user converts it
- **THEN** nothing is written and the conflict is reported

### Requirement: Trash on drives without one

When the system Trash refuses an item, the system SHALL offer to move it to `.trash` in the Vault and SHALL NOT delete it.

#### Scenario: Network drive

- **WHEN** the user trashes a note on a drive without a Trash and agrees
- **THEN** the note is in `.trash` at its old path, and an item with the same name there is kept

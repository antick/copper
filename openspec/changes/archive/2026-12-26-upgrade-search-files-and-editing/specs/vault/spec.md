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

### Requirement: Every file in the list

The file tree SHALL list every file of the Vault unless the user turns that off, SHALL leave out hidden files, and SHALL leave out what `.gitignore` files name when the user asks for that. A file that Copper cannot show SHALL open a page with its size and age, a button for another app and a button for its folder. Copper SHALL NOT start programs.

#### Scenario: Unknown file

- **WHEN** the user opens `report.docx`
- **THEN** Copper shows its facts and offers to open it in another app

#### Scenario: Program

- **WHEN** the user picks "Open in another app" for a file that the system would run
- **THEN** Copper shows the file in its folder and does not start it

### Requirement: File actions

The menus of a file SHALL offer to duplicate it, move it, copy its link and paths, show it in its folder and open it in another app. The user SHALL be able to select several files and move, archive or trash them together. Links SHALL follow moved files, also in embeds, and a move SHALL offer undo.

#### Scenario: Move several files

- **WHEN** the user selects three notes and moves them to a folder
- **THEN** the notes are there, links to them still work and one undo takes them back

#### Scenario: Embedded file moves

- **WHEN** a sound file that a note shows gets a new name
- **THEN** the note names the new file

### Requirement: Attachment places

The attachment folder SHALL accept the name and folder of the note. Copper SHALL use a file that is already in that folder with the same contents, and SHALL make large pasted pictures smaller when the user asks for that.

#### Scenario: Same picture twice

- **WHEN** the user pastes the same picture two times
- **THEN** the folder holds it once and both places show it

### Requirement: Files that open from the tree

The system SHALL list PDF, `.canvas` and `.excalidraw` files in the Vault tree as openable items alongside
Markdown, text, code, data and image files.

#### Scenario: PDF in a folder

- **WHEN** a Vault folder contains `manual.pdf`
- **THEN** the tree shows it with a PDF icon and opening it starts the PDF reader

#### Scenario: Other files

- **WHEN** a folder contains a file that Copper cannot show, such as `archive.zip`
- **THEN** the tree lists it, unless the user turned off Show every file

## REMOVED Requirements

### Requirement: PDF, board and sketch files in the tree

**Reason**: The tree now lists every file, so files that Copper cannot show are no longer hidden.

**Migration**: "Files that open from the tree" and "Every file in the list" replace it.

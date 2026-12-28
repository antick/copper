# Vault

## Purpose

Copper treats any user-chosen folder as a Vault: the canonical source of notes, tasks, and attachments. The desktop app opens vaults through the main process, assigns a stable vault id, and routes the renderer to a vault-scoped workspace.

## Requirements

### Requirement: Vault open and identity

The system SHALL assign each opened vault a 64-character lowercase hexadecimal id derived from the canonical filesystem path and SHALL expose that id to the renderer for routing and IPC.

#### Scenario: Open vault by folder path

- **WHEN** the renderer invokes `open_vault` with a folder path the user granted access to
- **THEN** the main process returns vault metadata including the stable vault id and the renderer navigates to the vault route

### Requirement: Recent vaults

The system SHALL persist and return a list of recently opened vaults so the welcome surface can reopen them without re-picking the folder when access is still valid.

#### Scenario: List recent vaults

- **WHEN** the renderer invokes `list_recent_vaults`
- **THEN** the main process returns recent vault entries ordered for display on the welcome screen

### Requirement: Vault tree

The system SHALL return a nested tree of files and folders inside an open vault for the file tree and navigation surfaces.

#### Scenario: Fetch vault tree

- **WHEN** the renderer invokes `vault_tree` with a valid vault id
- **THEN** the main process returns the scanned tree used by the file tree UI

### Requirement: Close vault

The system SHALL allow closing the active vault session so watchers and vault-scoped state can be torn down cleanly.

#### Scenario: Close active vault

- **WHEN** the renderer invokes `close_vault` for the active vault id
- **THEN** the main process stops vault-scoped work tied to that id

### Requirement: Links follow renames

The system SHALL update wiki links and Markdown links in every note, Journal entries and task files
included, when a file or folder is renamed through Copper, and the relative links of notes that
moved. Headings and link text SHALL stay the same. Links in code SHALL stay as they are. The system
SHALL say how many notes changed and offer Undo.

#### Scenario: Rename a linked note

- **WHEN** `Food.md` is renamed to `Places.md` and another note has `[[Food#Bakeries|bread]]`
- **THEN** that link becomes `[[Places#Bakeries|bread]]`

#### Scenario: Address on a line of its own

- **WHEN** `Food.md` is renamed to `Places.md` and another note has `[it][f]` with `[f]: Food.md`
- **THEN** that line becomes `[f]: Places.md`

#### Scenario: New name already in use

- **WHEN** a note is renamed to the name of a note in another folder
- **THEN** links to both notes use their Vault paths and still lead to the same notes as before

#### Scenario: Undo

- **WHEN** the user chooses Undo in the message
- **THEN** the file has its old name and the links lead to it again

#### Scenario: A note can't be changed

- **WHEN** one linking note can't be written
- **THEN** the rename and the other links still go through and the message counts the failure

#### Scenario: Links can't be checked

- **WHEN** the search index is damaged or missing
- **THEN** Copper builds it again before the rename, and says so when links still can't be checked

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

#### Scenario: Program that looks like something else

- **WHEN** a file is marked as a program, and its name is not that of a document or its content is that of a program
- **THEN** Copper does not start it

### Requirement: File actions

The menus of a file SHALL offer to duplicate it, move it, copy its link and paths, show it in its folder and open it in another app. The user SHALL be able to select several files and move, archive or trash them together. Links SHALL follow moved files, also in embeds, and a move SHALL offer undo.

#### Scenario: Move several files

- **WHEN** the user selects three notes and moves them to a folder
- **THEN** the notes are there, links to them still work and one undo takes them back

#### Scenario: Range from a file that is not in the list

- **WHEN** the user clicks a file, closes its folder and selects up to another file with Shift
- **THEN** the range does not start at the top of the list

#### Scenario: Embedded file moves

- **WHEN** a sound file that a note shows gets a new name
- **THEN** the note names the new file

#### Scenario: Embedded files share a name

- **WHEN** two folders have a picture with the same name and one of them gets a new name
- **THEN** only the notes that show that picture change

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

### Requirement: Locks

The user SHALL be able to lock a file or a folder. Copper SHALL refuse to change, move, rename or delete it, also from the command line and MCP, until the user unlocks it. The file SHALL stay readable and searchable, and Copper SHALL say that other programs can still change it.

#### Scenario: Open a locked note

- **WHEN** the user opens a locked note
- **THEN** it shows as locked, cannot be typed in and offers to unlock

#### Scenario: New file beside a locked one

- **WHEN** a copy, a clipped page or the note of a PDF would get the name of a locked file
- **THEN** it gets the next free name, and the locked file and its pictures stay

#### Scenario: Folder with a locked note

- **WHEN** the user moves a folder that holds a locked note
- **THEN** Copper refuses and names the note

#### Scenario: Folder that is a Vault itself

- **WHEN** the user deletes a folder with its own list of locks that holds a locked note
- **THEN** Copper refuses and names the note

#### Scenario: Rename elsewhere

- **WHEN** a note that a locked note links to is renamed
- **THEN** the locked note stays as it is and the message names it

#### Scenario: Two computers

- **WHEN** two computers change the list of locks before they sync with Git
- **THEN** both changes stay and no lock is lost

#### Scenario: Renamed before the lock arrived

- **WHEN** one computer locks a file or folder and syncs, and another one renamed it before it got the lock
- **THEN** the lock is on the new name after the next sync

#### Scenario: Renamed folder of a Vault inside

- **WHEN** one computer renames the folder of a Vault inside this one and another one changes its locks or its review before they sync
- **THEN** the changes of both are in the new folder, and the old one stays away

#### Scenario: Renamed before the lock was synced

- **WHEN** a rename from another computer arrives for a file that is locked here
- **THEN** the sync stops and asks the user to unlock it

#### Scenario: First lock comes from another computer

- **WHEN** another computer changes a note, locks it and syncs with Git
- **THEN** a Vault without locks takes the change and the lock

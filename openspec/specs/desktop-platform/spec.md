# Desktop platform

## Purpose

The Electron main process owns vault I/O, indexing, Git, updates, and security boundaries while the preload bridge exposes a narrow validated invoke channel and filesystem events to the renderer.

## Requirements

### Requirement: Invoke bridge

The system SHALL expose renderer access to native commands only through `copper:invoke` with arguments validated by `validateInvocation` in the shared command contract.

#### Scenario: Successful invoke

- **WHEN** the renderer calls a registered command with valid serializable args
- **THEN** the main handler dispatches to the native module and returns structured data

### Requirement: Filesystem watcher

The system SHALL emit normalized vault filesystem events to the renderer when files change on disk so open views can refresh without manual reload.

#### Scenario: External file edit

- **WHEN** a note file changes outside the editor
- **THEN** the watcher pipeline notifies the renderer subscription for that vault path

### Requirement: External links

The system SHALL open http and https links in the system browser through a dedicated IPC path rather than navigating the Electron window.

#### Scenario: Click external URL

- **WHEN** the user activates an external link in the app
- **THEN** the main process opens the URL externally per security rules

### Requirement: Auto-update commands

The system SHALL expose `check_for_update`, `download_update`, and `install_update` commands for the desktop update provider shown in the renderer.

#### Scenario: Check for updates

- **WHEN** the update provider requests a check
- **THEN** the main process handles `check_for_update` and returns availability metadata

### Requirement: Separate dev identity

The system SHALL use distinct application identity and user data paths for Copper Dev versus packaged Copper so development builds do not overwrite production app data.

#### Scenario: Dev app data isolation

- **WHEN** the user runs the Copper Dev build
- **THEN** settings and indexes are stored under the Dev-specific app data location

### Requirement: Stay on top

The system SHALL let the user keep the window above other windows until they turn it off or Copper
closes, from the top bar and the command palette. When the desktop does not allow it, the system SHALL
say so.

#### Scenario: Not supported

- **WHEN** the user turns it on and the desktop ignores the request
- **THEN** the button stays off and a message explains why

### Requirement: Command line

On macOS and Linux, the system SHALL let `copper` list Vaults, search, read files and add notes,
issues, Journal entries and boards without opening a window. It SHALL reach only Vaults that were
opened in Copper. It SHALL NOT delete files or change the text of notes, and SHALL change issues only
with the issue commands.

#### Scenario: Copper is open

- **WHEN** a command runs while Copper shows the same Vault
- **THEN** it answers in the terminal, and the new file appears in Copper

#### Scenario: Both add at once

- **WHEN** a command and the open app add issues or projects to a Vault at the same moment
- **THEN** each one gets an id of its own

#### Scenario: Answers for programs

- **WHEN** a command has `--json`
- **THEN** it prints one JSON object, also for an error, and the exit code says if it worked

#### Scenario: Safe retry

- **WHEN** a command that adds something runs again with the same `--key` and the same content
- **THEN** it gives the first answer and adds nothing

#### Scenario: Key with other content

- **WHEN** a key is used again with different content
- **THEN** the command fails and adds nothing

#### Scenario: Cut-off run

- **WHEN** a run with a key was stopped before it finished
- **THEN** a repeat fails and asks the user to check the Vault

#### Scenario: Answer not stored

- **WHEN** something was added but the answer for its key can't be stored, for example on a full disk
- **THEN** the run succeeds, and a repeat fails instead of adding it again

#### Scenario: Outside the Vault

- **WHEN** a path leads outside the Vault
- **THEN** the command fails without reading or writing it

#### Scenario: Install the command

- **WHEN** the user adds the `copper` command in Settings and another file already has that name
- **THEN** the file is left alone and Settings says why

#### Scenario: Index in use

- **WHEN** the search index is busy because another Copper process writes to it
- **THEN** the index is kept

#### Scenario: Several processes start on a new index

- **WHEN** several Copper processes open a Vault at the same time and it has no current search index
- **THEN** one process builds the index, the others wait for it, and all of them finish

#### Scenario: Save while the index is in use

- **WHEN** a note, to-do, property, link, clipped page, comment, issue or project is saved while the
  search index is busy, and nothing is taken back
- **THEN** the save is reported as done, and a later scan updates the index

### Requirement: Speed limits

The project SHALL measure the built app for start, first index, search, a 1 MB note, typing and memory, and SHALL fail the check when a number is over its limit.

#### Scenario: Slower search

- **WHEN** a change makes a search slower than its limit
- **THEN** `test:speed` fails and names the number

### Requirement: Notes in their own windows

The user SHALL be able to open a note in its own window, also from the menu of a tab. The window SHALL save to the same file as the main window, and both SHALL show the change. The window SHALL only reach the Vault of its note and SHALL NOT open or close Vaults or change settings.

#### Scenario: Edit in two windows

- **WHEN** the user types in a note window while the main window shows the same note
- **THEN** the file changes and the main window shows the new text

#### Scenario: Typing on after a save

- **WHEN** the user goes on typing in one window right after it saved
- **THEN** the other window shows the saved text and reports no conflict

#### Scenario: Changed settings

- **WHEN** the user changes the settings while a note window is open or hidden
- **THEN** the note window uses the new settings

#### Scenario: Note gets another place

- **WHEN** the user renames, moves or archives a note, or a folder around it, while a note window shows it
- **THEN** the window goes on with the note in its new place

#### Scenario: Main window shows another Vault

- **WHEN** the main window opens another Vault and a file changes in either Vault
- **THEN** a note window hears only of changes in its own Vault

#### Scenario: Another Vault

- **WHEN** a note window asks for a file of another Vault
- **THEN** the main process refuses the request

#### Scenario: Search or create from a note window

- **WHEN** the user clicks a tag, or creates the note of a link, in a note window
- **THEN** the main window opens the search or makes the note

### Requirement: Floating note

The user SHALL be able to choose one note that stays above other apps and to set a system shortcut that shows and hides it. Closing it SHALL hide it, so that the shortcut shows it again at once. A hidden floating note SHALL NOT keep Copper open when the user quits or, outside macOS and without a tray icon, closes the last window. Copper SHALL keep the choice when other settings change and when the note is renamed or moved.

#### Scenario: No note chosen

- **WHEN** the user presses the shortcut and has not chosen a note
- **THEN** Copper makes a note named Floating note in the Vault and shows it

#### Scenario: Chosen note is gone

- **WHEN** the floating note is the only window, its file was removed and the user presses the shortcut
- **THEN** another floating note takes its place and Copper stays open

#### Scenario: Shortcut not available

- **WHEN** another app already uses the shortcut
- **THEN** the setting says that the shortcut is not available

### Requirement: Background start

The user SHALL be able to start Copper with the computer. Copper SHALL then start without a window and SHALL show an icon in the system tray that opens and quits it. This SHALL be off until the user turns it on.

#### Scenario: Computer starts

- **WHEN** the setting is on and the user signs in to the computer
- **THEN** the shortcuts work and no window opens

### Requirement: Hidden from screen sharing

The user SHALL be able to keep the windows of Copper out of screen sharing and screenshots where the system supports it. On a system without this function, the setting SHALL say that it has no effect.

#### Scenario: Linux

- **WHEN** the user opens the setting on Linux
- **THEN** its description says that it has no effect there

### Requirement: Open and export from the terminal

`copper open` SHALL show a file of a known Vault in Copper. `copper export` SHALL write a note, a folder or several notes in each export format without showing a window, also while Copper is open. It SHALL NOT replace a file unless `--force` is given, and SHALL return an exit code other than 0 when it fails.

#### Scenario: File is there already

- **WHEN** the output file exists and `--force` is not given
- **THEN** the command fails, names the file and leaves it as it is

#### Scenario: No display

- **WHEN** the command runs on Linux without a display
- **THEN** the export still works

#### Scenario: Large folder

- **WHEN** the user exports a folder with a thousand notes
- **THEN** all of them are in the export

#### Scenario: Export stops

- **WHEN** the export ends before it is done
- **THEN** the command says so and returns an exit code other than 0

### Requirement: Links from other apps

A `copper://` link SHALL open a file at a heading, a search or the Today page in a Vault that the user opened before. A link SHALL NOT create, change or delete anything. The user SHALL be able to copy such a link for each file.

#### Scenario: Unknown Vault

- **WHEN** a link names a Vault that was never opened
- **THEN** Copper says so and opens nothing

### Requirement: Recent notes in the system

The Dock on macOS, the taskbar on Windows and the tray menu SHALL offer the notes that were open last.

#### Scenario: Open from the system

- **WHEN** the user chooses a recent note there
- **THEN** Copper shows it in its Vault

#### Scenario: Recent note moved or removed

- **WHEN** a recent note gets another name or place, or goes to the Trash
- **THEN** the list leads to its new place, or leaves it out

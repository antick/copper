## ADDED Requirements

### Requirement: Speed limits

The project SHALL measure the built app for start, first index, search, a 1 MB note, typing and memory, and SHALL fail the check when a number is over its limit.

#### Scenario: Slower search

- **WHEN** a change makes a search slower than its limit
- **THEN** CI fails and names the number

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

### Requirement: Floating note

The user SHALL be able to choose one note that stays above other apps and to set a system shortcut that shows and hides it. Closing it SHALL hide it, so that the shortcut shows it again at once. A hidden floating note SHALL NOT keep Copper open when the user quits.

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

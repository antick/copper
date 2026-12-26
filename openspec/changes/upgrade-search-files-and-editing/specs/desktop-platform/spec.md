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

#### Scenario: Another Vault

- **WHEN** a note window asks for a file of another Vault
- **THEN** the main process refuses the request

### Requirement: Floating note

The user SHALL be able to choose one note that stays above other apps and to set a system shortcut that shows and hides it. Closing it SHALL hide it, so that the shortcut shows it again at once. A hidden floating note SHALL NOT keep Copper open when the user quits.

#### Scenario: No note chosen

- **WHEN** the user presses the shortcut and has not chosen a note
- **THEN** Copper makes a note named Floating note in the Vault and shows it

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

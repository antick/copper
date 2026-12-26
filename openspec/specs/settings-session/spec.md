# Settings and session

## Purpose

Global settings and per-vault session state control appearance, editor typography, attachment folders, issue id prefix, and Tasks UI layout without storing that UI state inside Markdown files.

## Requirements

### Requirement: Load and save settings

The system SHALL load user settings with `load_settings` and persist changes with `save_settings` using the validated settings shape enforced by the IPC contract.

#### Scenario: Change theme

- **WHEN** the user selects a palette in appearance settings
- **THEN** the renderer saves settings and the UI theme updates from stored theme ids

### Requirement: Per-vault session persistence

The system SHALL save Tasks, Journal and Notes UI state per vault with `save_session`, including tabs, collapse flags, Tasks destinations, pinned projects, issue list column widths, the current Journal view with its back and forward history, and the active workspace mode.

#### Scenario: Persist task tabs

- **WHEN** the user opens or closes task tabs in a vault
- **THEN** the next `load_session` for that vault restores the same task tab set

#### Scenario: Persist the Journal view

- **WHEN** the user opens a Journal view or tag in a vault and reopens the vault
- **THEN** Journal restores that view, its back and forward history and the Journal workspace mode

#### Scenario: Older session

- **WHEN** a session saved before Journal existed is loaded
- **THEN** Journal starts on All entries with no history and other session state is unchanged

### Requirement: Settings routes

The system SHALL expose in-app settings sections for appearance, editor, files, and search under dedicated settings routes reachable from the shell.

#### Scenario: Open editor settings

- **WHEN** the user navigates to editor settings
- **THEN** the settings overlay or route shows typography controls backed by global settings

### Requirement: Attachment folder setting

The system SHALL honor the configured attachment folder name when importing attachments into the vault.

#### Scenario: Import uses configured folder

- **WHEN** the user imports an attachment with a custom attachment folder in settings
- **THEN** `import_attachment` stores files under that folder within the vault

#### Scenario: Attachment folder renamed

- **WHEN** the attachment folder or a folder above it is renamed in Copper
- **THEN** new attachments are stored in the renamed folder

### Requirement: Library and Assistant settings

The system SHALL expose Library and Assistant settings sections with validated values for
the library folder and assistant provider.

#### Scenario: Change the library folder

- **WHEN** the user sets a new library folder name
- **THEN** new items are written there and existing items stay where they are

#### Scenario: Invalid folder name

- **WHEN** the user enters a path that leaves the Vault
- **THEN** the main process rejects it and settings keep the previous value

#### Scenario: Folder in Archive

- **WHEN** the user sets the library folder or a recap's folder to Archive or a folder inside it
- **THEN** Copper says that Archive is reserved, keeps the previous value, and copies or sends nothing

### Requirement: Templates and hidden folder settings

The system SHALL keep the templates folder and the hidden folders in Settings, Files & Links, and
reject folder paths outside the Vault.

#### Scenario: Invalid folder

- **WHEN** the user enters `../notes`
- **THEN** the setting is not saved and the reason is shown

### Requirement: Capture shortcut setting

The system SHALL let the user record, change and turn off the global capture shortcut. It SHALL be off
at first and SHALL need Ctrl, Alt, Command or Super, or a function key.

#### Scenario: Shortcut refused

- **WHEN** another app has the shortcut or the desktop does not allow it
- **THEN** Settings say that it is not available

#### Scenario: Desktop binds its own keys

- **WHEN** the user opens the setting
- **THEN** it shows the command that opens the capture window, ready to copy

### Requirement: Accent color

Settings SHALL let the user choose an accent color for all themes or keep the color of the theme. Copper SHALL keep text in and on that color readable.

#### Scenario: Very light color

- **WHEN** the user picks a pale yellow in a light theme
- **THEN** links and buttons use a darker shade with enough contrast

#### Scenario: Back to the theme

- **WHEN** the user chooses the default
- **THEN** every theme uses its own accent

### Requirement: Currency rates

Currency conversion SHALL be off by default. When it is on, Copper SHALL download public daily rates and send no text from notes.

#### Scenario: Offline

- **WHEN** there is no network
- **THEN** the last saved rates are used with their date

#### Scenario: Back online

- **WHEN** a download failed and the network returns
- **THEN** Copper tries again within half an hour

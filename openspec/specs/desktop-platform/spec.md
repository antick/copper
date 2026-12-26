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
opened in Copper, and SHALL NOT change the text of existing files or
delete them.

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

#### Scenario: Save while the index is in use

- **WHEN** a note, to-do, property, link, clipped page, comment, issue or project is saved while the
  search index is busy, and nothing is taken back
- **THEN** the save is reported as done, and a later scan updates the index

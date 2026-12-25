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

### Requirement: PDF, board and sketch files in the tree

The system SHALL list PDF, `.canvas` and `.excalidraw` files in the Vault tree as openable items alongside
Markdown, text, code, data and image files.

#### Scenario: PDF in a folder

- **WHEN** a Vault folder contains `manual.pdf`
- **THEN** the tree shows it with a PDF icon and opening it starts the PDF reader

#### Scenario: Other binary files stay hidden

- **WHEN** a folder contains an unsupported binary file such as `archive.zip`
- **THEN** the tree continues to hide it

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

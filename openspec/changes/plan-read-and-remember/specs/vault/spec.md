## ADDED Requirements

### Requirement: Locks

The user SHALL be able to lock a file or a folder. Copper SHALL refuse to change, move, rename or delete it, also from the command line and MCP, until the user unlocks it. The file SHALL stay readable and searchable, and Copper SHALL say that other programs can still change it.

#### Scenario: Open a locked note

- **WHEN** the user opens a locked note
- **THEN** it shows as locked, cannot be typed in and offers to unlock

#### Scenario: Folder with a locked note

- **WHEN** the user moves a folder that holds a locked note
- **THEN** Copper refuses and names the note

#### Scenario: Rename elsewhere

- **WHEN** a note that a locked note links to is renamed
- **THEN** the locked note stays as it is and the message names it

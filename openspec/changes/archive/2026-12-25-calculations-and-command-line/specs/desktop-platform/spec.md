## ADDED Requirements

### Requirement: Command line

On macOS and Linux, the system SHALL let `copper` list Vaults, search, read files and add notes,
issues, Journal entries and boards without opening a window. It SHALL reach only Vaults that were
opened in Copper, and SHALL NOT change the text of existing files or
delete them.

#### Scenario: Copper is open

- **WHEN** a command runs while Copper shows the same Vault
- **THEN** it answers in the terminal, and the new file appears in Copper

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

#### Scenario: Outside the Vault

- **WHEN** a path leads outside the Vault
- **THEN** the command fails without reading or writing it

#### Scenario: Install the command

- **WHEN** the user adds the `copper` command in Settings and another file already has that name
- **THEN** the file is left alone and Settings says why

#### Scenario: Index in use

- **WHEN** the search index is busy because another Copper process writes to it
- **THEN** the index is kept

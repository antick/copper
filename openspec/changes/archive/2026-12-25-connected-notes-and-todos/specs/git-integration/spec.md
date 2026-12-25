## ADDED Requirements

### Requirement: Version history of a note

The system SHALL list the commits that changed a note, also under earlier names, with what each one
changed and the full text. It SHALL read them only after the user enables Git for the Vault, and
reading SHALL NOT change the repository.

#### Scenario: Restore

- **WHEN** the user restores a version
- **THEN** its text is saved to the note with a revision check, no commit is made, and Undo is offered

#### Scenario: Note changed on disk

- **WHEN** the note changes between reading and saving
- **THEN** nothing is written and the reason is shown

#### Scenario: No Git

- **WHEN** the Vault is not a repository or Git is not enabled
- **THEN** the window says so, and offers to enable Git when that would help

#### Scenario: Unsafe request

- **WHEN** a request has anything but a full commit id or a path in the Vault
- **THEN** the main process refuses it

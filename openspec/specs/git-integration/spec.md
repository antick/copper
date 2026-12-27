# Git integration

## Purpose

When a vault is a Git repository, Copper surfaces status and diffs and can publish commits from the desktop app after the user enables Git for that vault.

## Requirements

### Requirement: Enable Git per vault

The system SHALL let the user enable Git integration for a vault with `git_enable` before showing publish workflows.

#### Scenario: Turn on Git

- **WHEN** the user enables Git for an open vault
- **THEN** subsequent Git status queries use the enabled vault repository

### Requirement: Git status

The system SHALL report repository status for the vault with `git_status` for display in shell Git controls.

#### Scenario: View status badge

- **WHEN** Git is enabled and the working tree changes
- **THEN** the Git status control reflects output from `git_status`

### Requirement: Diff review

The system SHALL load per-file diffs with `git_diff` for review in the Git diff view before publishing.

#### Scenario: Inspect changed note

- **WHEN** the user opens the diff view for a changed Markdown file
- **THEN** the UI renders diff content from `git_diff` for that path

### Requirement: Publish

The system SHALL create a commit and push with `git_publish`, accepting an optional commit message supplied by the user.

#### Scenario: Publish vault changes

- **WHEN** the user confirms publish with a message
- **THEN** the main process runs `git_publish` and updates the remote configured for the vault repo

### Requirement: Version history of a note

The system SHALL list the commits that changed a note, also under earlier names, with what each one
changed and the full text. It SHALL read them only after the user enables Git for the Vault, and
reading SHALL NOT change the repository.

#### Scenario: Restore

- **WHEN** the user restores a version
- **THEN** its text is saved to the note with a revision check, no commit is made, and Undo is offered

#### Scenario: Version that can't be read

- **WHEN** a version is too large or is not UTF-8 text
- **THEN** the window says so and does not offer to restore it

#### Scenario: Note changed on disk

- **WHEN** the note changes between reading and saving
- **THEN** nothing is written and the reason is shown

#### Scenario: No Git

- **WHEN** the Vault is not a repository or Git is not enabled
- **THEN** the window says so, and offers to enable Git when that would help

#### Scenario: Unsafe request

- **WHEN** a request has anything but a full commit id or a path in the Vault
- **THEN** the main process refuses it

### Requirement: Versions without Git

The system SHALL keep the text of a note from before each stretch of changes that Copper makes, in its own data on this computer and never in the Vault. It SHALL keep up to 50 versions of a note for up to 90 days. Versions SHALL follow a renamed or moved note.

#### Scenario: Vault without Git

- **WHEN** the user opens Version history of a note that they changed
- **THEN** the earlier texts are listed, each shows what changed since then, and one can be restored and the restore undone

#### Scenario: Most of a note is removed

- **WHEN** a save removes more than half of a note
- **THEN** the text from before is kept at once

#### Scenario: Versions can't be written

- **WHEN** keeping a version fails
- **THEN** the note is still saved

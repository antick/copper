## ADDED Requirements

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

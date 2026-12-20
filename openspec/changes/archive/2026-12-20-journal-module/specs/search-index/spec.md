## ADDED Requirements

### Requirement: Journal entries in the index

The system SHALL index Journal entry files with their tags, pinned and archived state, and SHALL keep them out of Notes search results, note lists and the file tree.

#### Scenario: Search notes

- **WHEN** the user searches notes for a word that appears only in a Journal entry
- **THEN** Notes search returns no result for that entry

#### Scenario: Schema upgrade

- **WHEN** a Vault indexed by an older Copper version is opened
- **THEN** the index is rebuilt automatically and Journal entries already on disk appear in the timeline

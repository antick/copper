## ADDED Requirements

### Requirement: Note to-dos in the index

The system SHALL index the checkboxes of notes with their line, and SHALL keep them current as notes
are added, edited and deleted. Checkboxes in code, properties, task boards, issues and Journal
entries SHALL NOT be indexed.

#### Scenario: Schema upgrade

- **WHEN** a Vault indexed by an older version is opened
- **THEN** the index is rebuilt and the to-dos in existing notes appear

### Requirement: First image of a note

The system SHALL index the first image in a note that is a file in the Vault, for use in note lists.

#### Scenario: Image outside the Vault

- **WHEN** a note shows an image from the web or from outside the Vault
- **THEN** that image is not used

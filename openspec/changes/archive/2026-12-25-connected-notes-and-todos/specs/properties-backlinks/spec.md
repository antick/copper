## ADDED Requirements

### Requirement: Unlinked mentions

The system SHALL list notes that contain the title or file name of the open note and have no link to
it, and SHALL turn those mentions into links on request.

#### Scenario: What counts

- **WHEN** the name is in code, a heading, properties, a web address or another link
- **THEN** it is not a mention

#### Scenario: Link all

- **WHEN** the user links the mentions of several notes
- **THEN** Copper asks first, keeps the words as written, and says how many notes changed and failed

#### Scenario: Left out

- **WHEN** a note is archived, hidden, a template or a Journal entry
- **THEN** its mentions are not listed

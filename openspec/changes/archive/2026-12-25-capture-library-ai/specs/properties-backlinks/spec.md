# Properties and backlinks

## ADDED Requirements

### Requirement: Property suggestions

The system SHALL suggest property names and values already used in the Vault, most used first. A
suggestion SHALL never stop the user from entering a new name or value.

#### Scenario: Existing name

- **WHEN** the user adds a property and types `bud` while other notes use `budget`
- **THEN** `budget` is offered with the number of notes that use it

### Requirement: Backlinks from labelled links

The system SHALL count `[[Note|label]]` and `[[Note#Heading|label]]` as links to `Note`.

#### Scenario: Labelled link

- **WHEN** a note contains `[[Packing|the bags]]`
- **THEN** it is listed in the backlinks of `Packing`

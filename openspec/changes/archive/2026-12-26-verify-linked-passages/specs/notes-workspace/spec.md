## ADDED Requirements

### Requirement: Resolve passages against current content
Copper SHALL use Markdown source matches for reader navigation, share heading IDs before math rendering and validate each queued passage immediately before sending it.

#### Scenario: Search a rendered note
- **WHEN** a Vault search matches a table header or a word also shown by a reader control
- **THEN** the reader reveals the source match and ignores the control

#### Scenario: Inline math in a heading
- **WHEN** a heading with inline math precedes an equivalent plain heading
- **THEN** copied IDs identify the same occurrences in the editor, reader and linked previews

#### Scenario: A queued passage changes
- **WHEN** another passage changes or its annotation is removed while a previous request runs
- **THEN** the remaining request for that passage is skipped and Copper reports the skip

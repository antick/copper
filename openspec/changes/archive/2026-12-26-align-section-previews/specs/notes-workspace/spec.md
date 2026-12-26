## ADDED Requirements

### Requirement: Consistent preview targets
Copper SHALL exclude board columns from section ID numbering and resolve pinned excerpts using reader heading IDs before text matches.

#### Scenario: A section shares a board column name
- **WHEN** a task board column and a later section both say Done
- **THEN** the done anchor targets the real section in the reader and editor

#### Scenario: Pin the second section
- **WHEN** a preview targets the generated ID of a repeated heading
- **THEN** pinning preserves the excerpt starting at that occurrence and opening to the side targets the same section

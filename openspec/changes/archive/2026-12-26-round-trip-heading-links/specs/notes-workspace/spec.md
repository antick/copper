## ADDED Requirements

### Requirement: Heading link round trips
Copper SHALL copy the selected section ID in the editor and follow local reader links by exact ID before visible name.

#### Scenario: Copy the second matching heading
- **WHEN** a user copies a link to the second Budget heading after a linked Budget heading
- **THEN** the link retains the target note and resolves to budget-1

#### Scenario: Click a visible name inside a note
- **WHEN** a local Markdown link names a heading inside a folded parent
- **THEN** the reader reveals and scrolls to that heading while preserving exact equation and footnote anchors

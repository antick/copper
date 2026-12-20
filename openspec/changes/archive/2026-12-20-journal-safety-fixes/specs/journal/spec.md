## ADDED Requirements

### Requirement: Safe conversion and indexing
Copper SHALL preserve newer entries during conversion, isolate Journal storage from Tasks discovery and report individual Journal read failures.

#### Scenario: Concurrent edit during conversion
- **WHEN** the source changes after issue creation
- **THEN** the newer entry remains active and the notice links to the created issue

#### Scenario: Unreadable file
- **WHEN** an individual Journal file cannot be read
- **THEN** readable files remain indexed, the path and reason are shown and the warning clears after recovery or removal

#### Scenario: Markdown examples
- **WHEN** headings or code contain tags or code contains checklist examples
- **THEN** these examples do not contribute tags or tasks

#### Scenario: Misplaced task metadata
- **WHEN** a Journal file declares issue or project metadata
- **THEN** it is reported as invalid Journal content and excluded from Tasks and ID allocation

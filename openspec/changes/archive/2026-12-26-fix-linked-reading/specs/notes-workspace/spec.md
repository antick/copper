## ADDED Requirements

### Requirement: Linked reading continuity
Notes SHALL preserve unchanged marks during refresh, detach annotations after trash, disclose incomplete link inspection, follow rendered citations, restore same-note jumps and keep grouped tabs together.

#### Scenario: Review file changes
- **WHEN** a board or PDF companion cannot be checked
- **THEN** the rename review warns about incomplete inspection

#### Scenario: Return from search
- **WHEN** a reader jumps within the current note and chooses Back
- **THEN** the prior reading position returns

#### Scenario: Refresh or replace
- **WHEN** a note refreshes with unrelated edits
- **THEN** unchanged passages remain marked and changed passages stay protected

#### Scenario: Reuse a trashed path
- **WHEN** a new note replaces a trashed one
- **THEN** the new note has no inherited marks or suggestions

#### Scenario: Follow a citation
- **WHEN** a backlink points into a folded section
- **THEN** the reader reveals the referenced block

#### Scenario: Move tabs
- **WHEN** a tab is reordered across a group boundary
- **THEN** the group retains one header

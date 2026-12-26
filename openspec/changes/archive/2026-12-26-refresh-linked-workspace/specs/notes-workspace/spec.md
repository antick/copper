## ADDED Requirements

### Requirement: Keep linked views current
Copper SHALL keep pin destinations and open backlink views synchronized with workspace file changes.

#### Scenario: Rename, move and undo with a pinned section
- **WHEN** a pinned note or its parent folder moves or the move is undone
- **THEN** the pin keeps its excerpt and opens the original heading at its current path

#### Scenario: Trash a pinned destination
- **WHEN** a note or parent folder goes to Trash
- **THEN** pins for that destination close

#### Scenario: Edit a reference beside its target
- **WHEN** a link is added or removed in another pane and indexing completes
- **THEN** the open destination updates its heading counts and backlinks without reopening

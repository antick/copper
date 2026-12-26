## ADDED Requirements

### Requirement: Linked reading
Notes SHALL support pinnable movable previews with side opening, contextual backlinks, search previews and match navigation, position history, section folding and equation references.

#### Scenario: Follow a reference
- **WHEN** a reader opens a matching passage and goes back
- **THEN** the previous reading position is restored

#### Scenario: Inspect a link
- **WHEN** the reader pins a preview
- **THEN** the reference remains available while working

### Requirement: Organize and share notes
Notes SHALL provide named collapsible colored tab groups, combined PDF and HTML export and link impact review with rename undo.

#### Scenario: Export a selection
- **WHEN** several notes are selected for export
- **THEN** the combined document includes the selected notes without modifying the originals

#### Scenario: Review a rename
- **WHEN** a rename affecting links is cancelled
- **THEN** files remain unchanged

### Requirement: Passage review
Notes SHALL retain local annotations across reloads, allow task creation and offer explicit batch AI review with per-change decisions.

#### Scenario: Review stale text
- **WHEN** a marked passage changed before applying a suggestion
- **THEN** Copper avoids overwriting the changed text and reports the problem

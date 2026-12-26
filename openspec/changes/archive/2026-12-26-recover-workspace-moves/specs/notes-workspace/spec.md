## ADDED Requirements

### Requirement: Recover after workspace moves
Copper SHALL reconcile completed filesystem changes independently of search indexing and preserve local annotations during path conflicts.

#### Scenario: Destination already has local annotations
- **WHEN** a folder moves to a path with old annotation records
- **THEN** unrelated annotations follow their notes, displaced records remain separate and the rename notice reports the conflict

#### Scenario: Search fails after rename, trash or undo
- **WHEN** the filesystem operation succeeds and the following scan fails
- **THEN** tabs and pins follow the completed operation and Copper warns about search without reporting the file operation as failed

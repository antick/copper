## ADDED Requirements

### Requirement: Journal recovery and cross-workspace navigation
The system SHALL isolate entry drafts by Vault and path, preserve external changes and make conversion retries safe.

#### Scenario: Retry after archive collision
- **WHEN** the same entry revision is converted again after archiving failed
- **THEN** Copper reuses the existing issue and retries archiving, including after reload

#### Scenario: Rapid external change
- **WHEN** another program edits or deletes a recently saved entry
- **THEN** Journal refreshes even within the save echo window

#### Scenario: Copies with the same id
- **WHEN** two files share an entry id
- **THEN** their drafts remain separate and removing one recovers its draft

#### Scenario: Capture from Archived
- **WHEN** New Journal entry runs with Archived selected
- **THEN** All entries opens and the composer receives focus

#### Scenario: Note titles
- **WHEN** a link names a note by title outside the recent 500
- **THEN** Journal can open the note and matching Journal headings cannot divert Notes backlinks

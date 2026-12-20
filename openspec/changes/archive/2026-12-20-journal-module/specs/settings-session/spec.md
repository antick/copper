## MODIFIED Requirements

### Requirement: Per-vault session persistence

The system SHALL save Tasks, Journal and Notes UI state per vault with `save_session`, including tabs, collapse flags, Tasks destinations, pinned projects, issue list column widths, Journal tabs and the active workspace mode.

#### Scenario: Persist task tabs

- **WHEN** the user opens or closes task tabs in a vault
- **THEN** the next `load_session` for that vault restores the same task tab set

#### Scenario: Persist Journal tabs

- **WHEN** the user opens Journal tag or view tabs in a vault and reopens the vault
- **THEN** Journal restores the same tabs, the active tab and the Journal workspace mode

#### Scenario: Older session

- **WHEN** a session saved before Journal existed is loaded
- **THEN** Journal starts with a single All entries tab and other session state is unchanged

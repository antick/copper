## MODIFIED Requirements

### Requirement: Activity rail

The system SHALL expose Notes, Tasks and Journal entry points from the activity rail without showing Notes-only controls such as the note-list toggle in Tasks or Journal mode.

#### Scenario: Tasks mode chrome

- **WHEN** workspace mode is Tasks
- **THEN** the shell does not surface Notes-only note-list toggle controls in shared chrome

#### Scenario: Journal mode chrome

- **WHEN** workspace mode is Journal
- **THEN** the shell shows the shared top bar and tab strip with Journal tabs and does not surface Notes-only or Tasks-only controls

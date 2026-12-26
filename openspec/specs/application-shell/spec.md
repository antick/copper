# Application shell

## Purpose

The shared application shell frames Notes and Tasks with a 42px workspace top bar, activity rail, status bar, window navigation, and module-specific content regions that reuse the same chrome geometry.

## Requirements

### Requirement: Workspace top bar

The system SHALL render a shared workspace top bar with tab strip, navigation controls, and module actions while preserving the 42px height and drag region behavior across Notes and Tasks.

#### Scenario: Switch module

- **WHEN** the user toggles between Notes and Tasks on the activity rail
- **THEN** the top bar remains the shared component with module-appropriate trailing actions

### Requirement: Activity rail

The system SHALL expose Notes, Tasks and Journal entry points from the activity rail without showing Notes-only controls such as the note-list toggle in Tasks or Journal mode.

#### Scenario: Tasks mode chrome

- **WHEN** workspace mode is Tasks
- **THEN** the shell does not surface Notes-only note-list toggle controls in shared chrome

#### Scenario: Journal mode chrome

- **WHEN** workspace mode is Journal
- **THEN** the shell shows the shared top bar with back and forward controls and the current Journal view as a single title instead of tabs, and does not surface Notes-only or Tasks-only controls

#### Scenario: Open a note from Journal
- **WHEN** the user opens a note through Quick Open or Vault search or creates a note from Journal
- **THEN** Notes becomes visible with the requested preview or pinned tab

#### Scenario: Rename a visible file
- **WHEN** Journal is visible or no eligible Notes file is active
- **THEN** the palette omits Rename file and F2 cannot queue a rename dialog for a hidden tab

### Requirement: Hash routing in packaged app

The system SHALL use hash-based router history when the renderer loads from a `file://` origin so in-app routes work inside Electron.

#### Scenario: Electron navigation

- **WHEN** the desktop app loads the renderer from the packaged file URL
- **THEN** TanStack Router uses hash history for in-app paths

### Requirement: Status bar

The system SHALL show vault and document status information in a bottom status bar tied to the active workspace context.

#### Scenario: Active note context

- **WHEN** the user edits a note in Notes
- **THEN** the status bar reflects contextual information for the active document

### Requirement: What is new

After an update Copper SHALL show the main changes of the new version once, in a card that does not block work, and SHALL offer the same text in Settings.

#### Scenario: First start after an update

- **WHEN** a newer version starts for the first time
- **THEN** the card is shown and does not return after it is closed

#### Scenario: New installation

- **WHEN** Copper starts for the first time
- **THEN** the card is not shown

# Spec Delta

## ADDED Requirements

### Requirement: Split editor

The system SHALL let the user show two Notes editor panes side by side, each with its own tab
strip and active note, with exactly one focused pane that receives open-note actions.

#### Scenario: Open to the side

- **WHEN** the user chooses Open to the side for the active note in a single pane
- **THEN** a second pane opens beside the first with that note active and focused, and the
  original pane keeps its other tabs

#### Scenario: Focus follows interaction

- **WHEN** the user clicks or moves keyboard focus into the unfocused pane
- **THEN** that pane becomes focused, and properties, backlinks, file actions and tab commands
  apply to its active note without reloading either editor

#### Scenario: A note is open in one pane only

- **WHEN** the user opens a note that is already open in the other pane
- **THEN** Copper focuses that pane and its tab instead of opening a second editor for the note

#### Scenario: Close the split

- **WHEN** the user chooses Close split, or closes the last tab in a pane
- **THEN** the remaining tabs are kept in a single pane and no tab is lost

#### Scenario: Unsaved edits survive focus changes

- **WHEN** the user types in one pane and focuses the other before the save completes
- **THEN** the edit is saved normally and no stale-write conflict is reported

#### Scenario: Narrow editor area

- **WHEN** the editor area is too narrow for two panes side by side
- **THEN** the panes stack vertically and both remain visible

#### Scenario: File operations update both panes

- **WHEN** a note open in the unfocused pane is renamed, archived, moved or deleted
- **THEN** that pane's tab follows the new path or is removed

## MODIFIED Requirements

### Requirement: Tab session

The system SHALL persist open note tabs, the active tab path, sidebar collapse flags, favorites,
and the split editor's tabs, active path and side per vault in session storage separate from
note file content.

#### Scenario: Restore tabs on return

- **WHEN** the renderer loads session for a vault id via `load_session`
- **THEN** the tab strip and pane collapse state match the saved session object

#### Scenario: Restore a split

- **WHEN** a saved session contains a split with tabs that still exist in the Vault
- **THEN** both panes are restored with their tabs, active notes and focused side, and a split
  left without tabs is restored as a single pane

#### Scenario: Older sessions

- **WHEN** a session saved before split editors existed is loaded
- **THEN** it restores as a single pane with no error

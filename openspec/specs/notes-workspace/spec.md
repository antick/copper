# Notes workspace

## Purpose

The Notes workspace is the default vault mode for browsing folders, opening note tabs, editing Markdown, and viewing properties and backlinks in a shared shell layout with resizable panes.

## Requirements

### Requirement: Notes mode in app shell

The system SHALL host Notes inside the vault app shell with left file tree, optional note list, central editor, and optional properties pane driven by per-vault session state.

#### Scenario: Enter notes workspace

- **WHEN** the user opens a vault and the session workspace mode is Notes
- **THEN** the shell renders the notes layout with tabs, sidebars, and editor pane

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

### Requirement: File tree mutations

The system SHALL create, rename, move, archive, restore, and trash note paths through validated IPC so tree changes stay consistent with on-disk Markdown files.

#### Scenario: Rename note from tree

- **WHEN** the user renames a note in the file tree and the renderer invokes `rename_path`
- **THEN** the main process updates the file on disk and the tree reflects the new path

### Requirement: Welcome entry

The system SHALL route the application root to a welcome surface where the user picks or reopens a vault before entering a vault route.

#### Scenario: Initial navigation

- **WHEN** the user loads the app without an active vault route
- **THEN** the router sends them to the welcome route that offers vault selection

### Requirement: Note export

The system SHALL let the user export the active Markdown note as a standalone PDF or HTML
document from the note's file actions menu and the command palette, without entering reading
mode and without changing the note file.

#### Scenario: Export a note as PDF

- **WHEN** the user chooses Export as PDF for an open note and confirms the save dialog
- **THEN** Copper writes a PDF named after the note by default that contains the note title and
  rendered content, and reports that the export was saved

#### Scenario: Export a note as HTML

- **WHEN** the user chooses Export as HTML for a note that shows a Vault image
- **THEN** the saved HTML file contains the rendered note with the image embedded, opens
  without Copper or network access to the Vault, and contains no scripts

#### Scenario: Unsaved edits are exported

- **WHEN** the note has edits that are not saved yet
- **THEN** Copper flushes them before exporting, and exports the recovery draft if the save
  fails, so the export matches what the editor shows

#### Scenario: Properties are not exported

- **WHEN** the note starts with YAML front matter
- **THEN** the exported document omits the front matter

#### Scenario: Cancel or fail

- **WHEN** the user cancels the save dialog, or writing the file fails
- **THEN** the note is unchanged, no partial file is reported as saved, and Copper shows that
  the export was canceled or failed

#### Scenario: Isolated PDF rendering

- **WHEN** Copper renders a PDF
- **THEN** the content is rendered in a hidden window that runs no scripts, cannot navigate or
  open windows, and can load only the export document and embedded or `https:` images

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

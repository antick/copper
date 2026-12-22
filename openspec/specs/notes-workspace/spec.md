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
and the split editor's panes, their tabs and active paths, the focused pane's position and each
pane's width share per vault in session storage separate from note file content.

#### Scenario: Restore tabs on return

- **WHEN** the renderer loads session for a vault id via `load_session`
- **THEN** the tab strip and pane collapse state match the saved session object

#### Scenario: Restore a split

- **WHEN** a saved session contains a split with tabs that still exist in the Vault
- **THEN** every pane is restored with its tabs, active note, focused position and width, and
  panes left without tabs are dropped, with a single remaining pane restored without a split

#### Scenario: Pane widths survive a restart

- **WHEN** the user resizes the split panes and restarts Copper
- **THEN** the panes come back with the same shares of the editor width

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
mode and without changing the note file, and SHALL save reading mode's PDF and HTML exports
the same way.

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

#### Scenario: Save from reading mode

- **WHEN** the user chooses Save PDF or Save HTML from reading mode's Share menu, in a Vault or
  in the standalone Markdown viewer
- **THEN** Copper saves the same standalone document as the note export, named after the note,
  instead of printing the window

### Requirement: Split editor

The system SHALL let the user show up to four Notes editor panes side by side, each with its own
tab strip and active note, with exactly one focused pane that receives open-note actions.

#### Scenario: Open to the side

- **WHEN** the user chooses Open to the side for the active note in a pane with other tabs and
  fewer than four panes are open
- **THEN** a new pane opens on the right of that pane with the note active and focused, and the
  original pane keeps its other tabs

#### Scenario: Open to the side with four panes

- **WHEN** four panes are open, or the note is its pane's only tab, and the user chooses Open to
  the side
- **THEN** the note moves to the neighbouring pane and that pane is focused

#### Scenario: Focus follows interaction

- **WHEN** the user clicks or moves keyboard focus into an unfocused pane, or chooses Focus next
  editor pane
- **THEN** that pane becomes focused, and properties, backlinks, file actions and tab commands
  apply to its active note without reloading any editor

#### Scenario: A note is open in one pane only

- **WHEN** the user opens a note that is already open in another pane
- **THEN** Copper focuses that pane and its tab instead of opening a second editor for the note

#### Scenario: Drag a tab to another pane

- **WHEN** the user drags a tab onto another pane's tab strip or editor
- **THEN** the note moves into that pane at the drop position and that pane is focused, and a
  pane left without tabs closes

#### Scenario: Drag a tab to an editor edge

- **WHEN** fewer than four panes are open and the user drops a tab on the left or right edge of
  an editor
- **THEN** a new pane with that note opens on that side of the editor

#### Scenario: Resize panes

- **WHEN** the user drags the divider between two panes, or focuses it and presses the arrow,
  Home or End keys
- **THEN** the two panes beside it change width and neither becomes narrower than the minimum

#### Scenario: Close a pane

- **WHEN** the user chooses Close pane
- **THEN** that pane closes and its tabs move to the pane beside it

#### Scenario: Close the split

- **WHEN** the user chooses Close split, or closes the last tab in the only other pane
- **THEN** the remaining tabs are kept in a single pane and no tab is lost

#### Scenario: Unsaved edits survive focus changes

- **WHEN** the user types in one pane and focuses another before the save completes
- **THEN** the edit is saved normally and no stale-write conflict is reported

#### Scenario: Narrow editor area

- **WHEN** the editor area is too narrow for the panes side by side
- **THEN** the panes stack vertically and all remain visible

#### Scenario: File operations update both panes

- **WHEN** a note open in the unfocused pane is renamed, archived, moved or deleted
- **THEN** that pane's tab follows the new path or is removed

#### Scenario: File operations update every pane

- **WHEN** a note open in an unfocused pane is renamed, archived, moved or deleted
- **THEN** that pane's tab follows the new path or is removed

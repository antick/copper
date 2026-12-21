# Proposal

## Why

Notes shows one editor at a time. Writing while consulting another note means switching tabs
back and forth. A side-by-side split lets people read one note while editing another.

## What Changes

- The Notes editor can show two editor panes side by side, each with its own shared
  `WorkspaceTopBar` tab strip, active note, reading mode and save indicator.
- **Open to the side** moves the active note into the other pane, creating the split when it
  does not exist. It is available from the note's More file actions menu, the command palette
  and a keyboard shortcut. **Close split** merges the other pane's tabs back into the focused
  pane, so no tab is lost.
- One pane is focused at a time. Clicking or focusing inside a pane focuses it. Opening notes
  from the file tree, note list, search, quick open, links and history goes to the focused pane.
  Properties, backlinks, rename, archive, trash and tab commands act on the focused pane's note.
- A note is open in at most one pane. Opening a note that is already open in the other pane
  focuses that pane and its tab instead of opening a second editor.
- Closing the last tab of a pane closes the split.
- The split, its tabs and the focused side persist per Vault in session state, never in
  Markdown. Rename, move, archive and delete update tabs in both panes. The divider width is
  kept for the app session, like the other pane widths.
- When the editor area is too narrow for two panes side by side, the panes stack vertically
  so neither pane's tabs disappear.

Current behavior that stays: a single pane is the default and keeps its existing layout and
geometry; tasks, journal and focus modes are unchanged.

Non-goals: more than two panes, vertical (top and bottom) splits, dragging tabs between panes,
and showing the same note in both panes.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `notes-workspace`: adds a split editor requirement and extends tab session persistence.

## Impact

- Renderer: session reducer and types, notes workspace layout, editor pane chrome, app shell
  session restore and save, workspace actions, command registry, CSS.
- Session schema: an optional `notesSplit` field in the per-Vault session (renderer
  normalization, IPC contract and native normalization). Older sessions load unchanged.

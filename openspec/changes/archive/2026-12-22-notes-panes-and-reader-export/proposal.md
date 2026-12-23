# Proposal

## Why

The split editor shipped with two panes, a divider width that reset on restart, and no way
to drag a tab from one pane to another. Reading mode's Share menu also saved PDFs by
printing the whole window under the name `Document.pdf`, and saved HTML with a different,
minimal template, so its output did not match the note export in the file actions menu.

## What Changes

- The Notes editor shows up to four panes side by side. **Open to the side** moves the
  active note into a new pane on the right of the focused pane, or into the neighbouring
  pane when four panes are open or the note is the pane's only tab.
- Tabs can be dragged between panes: onto another pane's tab strip at a position, onto
  another pane's editor, or onto the left or right edge of an editor to make a new pane there.
- **Close pane** closes one pane and keeps its tabs in the pane beside it. **Close split**
  still merges every pane into the focused one. **Focus next editor pane** cycles focus.
- Each pane's share of the editor width is kept in the per-Vault session and restored on
  restart. Adding a pane splits its neighbour's share; closing a pane gives its share to
  the pane beside it.
- Reading mode's **Save PDF** and **Save HTML**, in the app and in the standalone Markdown
  viewer, use the same isolated export as the file actions menu: a save dialog named after
  the note, a script-free document with embedded images, and a PDF rendered in a hidden
  window. The command that printed the whole window is removed.

Current behavior that stays: a note is open in one pane only, narrow editor areas stack the
panes vertically, and the other pane widths (sidebar, note list, properties) are unchanged.

Non-goals: vertical (top and bottom) split layouts, more than four panes, and showing the same
note in two panes.

## Capabilities

### Modified Capabilities

- `notes-workspace`: Split editor, Tab session and Note export.

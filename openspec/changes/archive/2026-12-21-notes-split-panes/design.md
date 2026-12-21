# Design

## Context

`SessionState` holds one tab list (`tabs`, `activePath`). Most of the app reads those fields as
"the note the user is working on": properties, backlinks, rename, archive, trash, history,
close and cycle tab commands, and Tasks integration. Each `CopperEditor` owns a debounced save
queue and a recovery draft keyed by Vault and path, so two editors on one path would race each
other and raise false stale-write conflicts. Several document commands are global window events
(`copper:search-document`, `copper:save-document`).

## Goals / Non-Goals

**Goals:** a second pane with minimal change to existing callers, no duplicate editors for one
path, no remounting editors when focus moves, and persisted layout.

**Non-Goals:** a general pane tree or grid.

## Decisions

1. **Focused pane stays in `tabs`/`activePath`; the other pane lives in `split`.**
   `split = { tabs, activePath, side }` where `side` is where the unfocused pane is drawn.
   Focusing the other pane swaps the two tab lists and flips `side`. Every existing reader of
   `session.tabs`/`activePath` therefore keeps meaning "the focused pane" with no change.
   Alternative: a `panes[]` array with a focused index. Rejected: every caller would change.
2. **Render panes by screen side, not by focus.** The left and right `EditorPane` elements are
   keyed `left`/`right` and pick their data from the focused or unfocused list. Swapping focus
   therefore does not remount editors, so cursor, scroll and pending saves are kept.
3. **One path, one pane.** Open actions check the other pane first and focus it when the path is
   there. `open-to-side` moves a tab instead of copying it. Restore drops split tabs that also
   appear in the focused pane.
4. **Pane-scoped events.** Only the focused editor answers `copper:search-document`. Saving and
   flushing still apply to every open editor, which is required before file operations.
5. **Layout.** Both panes sit inside one grid cell (`.copper-editor-group`) so the existing shell
   grid and the 42px top-bar geometry are unchanged. The divider reuses `PaneResizer`, which
   gains an accessible name, value semantics and arrow, Home and End keys, with a
   `--split-pane-width` variable; each pane keeps a 280px minimum width. The left
   restore-sidebar and navigation controls show only on the left pane; the properties toggle
   shows only on the right pane. The focused pane is marked with a 2px inset accent line on its
   top bar, which keeps the bar's geometry and does not dim the other pane's text.
6. **Narrow editor areas.** A container query on the editor cell stacks the panes vertically
   when it is narrower than two minimum-width panes. Hiding the unfocused pane was rejected:
   with the sidebar, note list and properties open, a default window leaves about 260px for
   the editor, and the moved tab would seem to vanish.
7. **Keyboard focus.** Open to the side and Focus other editor pane move keyboard focus into
   the focused pane's editor once it mounts. The file actions menu does not return focus to
   its trigger in the old pane after Open to the side, because that would focus the old pane.
8. **Persistence.** `notesSplit` is optional in `VaultSession`; the IPC contract accepts it, and
   both renderer and native normalization drop invalid or empty values. Older sessions have no
   field and load as a single pane.

## Risks / Trade-offs

- [Commands target the wrong pane] Tests cover open, close, rename, remove and restore in both
  panes; commands are documented as acting on the focused pane.
- [Narrow windows] Below two minimum-width panes the panes stack vertically, each with half
  the height.
- [Divider width resets on restart] Consistent with the sidebar, note list and properties
  widths, which are also not persisted.

## Migration Plan

Additive session field. Rolling back ignores `notesSplit`; its tabs are then simply not shown.

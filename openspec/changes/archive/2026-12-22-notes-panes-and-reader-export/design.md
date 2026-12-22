# Design

## Session model

`SessionState.tabs`/`activePath` stay the focused pane, so every existing caller keeps
working. `split` now holds the unfocused panes in screen order, the focused pane's screen
position (`focusedIndex`), optional `sizes` (shares of the editor width, summing to 1) and
`ids` (stable pane ids, so editors are not remounted when another pane is added or closed).

The reducer turns the state into a list of all panes, applies the action, and stores it back
through one normaliser. It removes duplicated paths (the focused pane wins), closes empty
panes and gives their size to a neighbour, folds panes beyond four into the last one, and
drops the split when one pane remains. New actions: `focus-pane {index?}`, `move-tab`
(into a pane at a tab index, or into a new pane before or after a pane), `close-pane` and
`resize-panes`.

## Persistence

`notesSplit` becomes `{ panes: [{ tabs, activePath }], focusedIndex, sizes | null }` in the
renderer normaliser, the IPC contract and the native normaliser. Sizes survive only when
every saved pane survives; otherwise the panes are restored with equal widths. The earlier
two-pane shape was never released, so it loads as a single pane.

## Layout and dragging

Each pane is wrapped in a slot whose `flex-grow` is its size, with a focusable divider
before every pane after the first. The divider resizes the two panes beside it, with a
280px minimum, and supports arrow keys, Home and End. Container queries stack 2, 3 or 4
panes vertically below 580, 870 or 1160px.

The shared `TabStrip` gets an optional drag type and drop handler, so Tasks is unaffected.
Note tabs carry their path in a private drag type. Dropping on a tab inserts beside it;
dropping on the strip's empty area appends; dropping on an editor moves the tab into that
pane, or into a new pane when it lands in the outer quarter of the editor and fewer than four
panes are open.

## Reader export

The pure part of the note export (front matter, wiki links, rendering, image embedding) moves
to `src/reader/export-document.ts`, with an image resolver parameter. The Vault export
resolves images through the Vault; the in-app reader calls the Vault export for its note; the
standalone viewer resolves images through its existing `image` action and sends the
document to a new `export` viewer action that calls the same main-process `exportNote`.
`save_reader_pdf` and `reader-pdf.ts` are removed.

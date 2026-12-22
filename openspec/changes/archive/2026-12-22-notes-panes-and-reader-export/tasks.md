# Tasks

## 1. Session model

- [x] 1.1 Generalise the split to up to four panes with stable ids, sizes, focus by index, move-tab, close-pane and resize-panes; verify with reducer tests.
- [x] 1.2 Persist panes, focused position and sizes through the renderer normaliser, IPC contract and native normaliser; verify with settings, contract and native session tests.

## 2. Layout and interaction

- [x] 2.1 Render N panes with stable keys, per-pane reading and save state, and size-based dividers with keyboard control; verify with component tests.
- [x] 2.2 Add tab dragging between tab strips and onto editors, including new panes at editor edges; verify with tab-strip, geometry and workflow tests.
- [x] 2.3 Add Close pane to the file actions menu and command palette, and cycle Focus next editor pane; verify with workflow tests.

## 3. Reader export

- [x] 3.1 Move the standalone document builder to the reader, route reading mode's Save PDF and Save HTML through the note export, add the viewer export action and remove the window-printing PDF command; verify with unit and contract tests.

## 4. Verification and docs

- [x] 4.1 Run focused tests, both test suites, typecheck, Biome, both production builds and `git diff --check`.
- [x] 4.2 Exercise three panes, tab dragging, edge drops, divider dragging, restart restore, stacked layout, reading-mode export and the standalone viewer export in the Electron app with a test Vault.
- [x] 4.3 Update the CHANGELOG, sync the spec delta, maintain the source inventory and run `pnpm run specs:check`.

# Tasks

## 1. Session model

- [x] 1.1 Add the split state, focus swap, open-to-side, close-split and cross-pane open, close, rename and remove handling to the session reducer; verify with reducer tests.
- [x] 1.2 Persist `notesSplit` through renderer normalization, the IPC contract and native normalization; verify with settings, contract and native session tests including older sessions.

## 2. Layout and interaction

- [x] 2.1 Render two editor panes keyed by side inside one grid cell with a keyboard-accessible divider, focus-on-interaction and per-pane reading mode and save state; verify with component tests.
- [x] 2.2 Add Open to the side and Close split to the More file actions menu, the command palette and keyboard shortcuts; scope in-file search to the focused editor; verify with component and registry tests.

## 3. Verification and docs

- [x] 3.1 Run focused tests, the frontend and native test suites, typecheck, Biome, the production web build and `git diff --check`; record results.
- [x] 3.2 Exercise split, focus, typing across panes, close split and restart restore in the Electron app with a test Vault.
- [ ] 3.3 Update the CHANGELOG, run `pnpm run specs:check`, sync the accepted spec delta and maintain the baseline inventory.

## Workflow follow-up

- Archive the change after verification and sync are complete.

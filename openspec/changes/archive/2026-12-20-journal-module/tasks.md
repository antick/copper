## 1. Planning
- [x] 1.1 Inspect Tasks storage, index, watcher, session and shell code and record current behavior in the proposal.
- [x] 1.2 Write proposal, design and spec deltas for `journal`, `application-shell`, `settings-session` and `search-index`.

## 2. Main process
- [x] 2.1 Add shared Journal paths, id format and tag parsing used by main process, renderer and web preview.
- [x] 2.2 Index Journal entries (schema version 5) and make Journal storage eligible for indexing and watching.
- [x] 2.3 Implement the Journal service: list, create, update with hash check, archive, restore and delete to Trash.
- [x] 2.4 Register IPC handlers and command-contract rules; extend session persistence for Journal fields.
- [x] 2.5 Native tests for storage, ids, conflicts, archive, restore, delete, indexing and eligibility.

## 3. Renderer
- [x] 3.1 Journal client API, queries and mutations with cache invalidation on file events.
- [x] 3.2 Journal tab reducer and session restore and save.
- [x] 3.3 Activity rail entry, workspace shell, sidebar (stats, heatmap, views, tag tree) and shared top bar.
- [x] 3.4 Composer, timeline, entry card, Markdown-subset renderer, inline editing, checklist toggles and entry menu.
- [x] 3.5 Convert to issue, promote to note, archive, restore and delete with confirmation.
- [x] 3.6 Web preview bridge support for Journal commands.
- [x] 3.7 Renderer tests for tags, rendering, reducer, session normalization and workspace flows.

## 4. Verification and docs
- [x] 4.1 Run focused tests, full test suites, typecheck, Biome, web build and `git diff --check`.
- [x] 4.2 Browser check of Journal in `dev:web`, including keyboard use and narrow widths.
- [x] 4.3 Update README, CHANGELOG and the source inventory.
- [x] 4.4 Run `pnpm run specs:check`, sync spec deltas and archive the change.

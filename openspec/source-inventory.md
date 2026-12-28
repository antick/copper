# Baseline source inventory

Inventory at `3d3924ea2e223c2c12b786827aed6aa308102cfa`. Links are discovery
aids, not claims of complete spec coverage or successful test execution.
Read [baseline.md](baseline.md) for conflicts and gaps. Runtime contracts also
live in `apps/desktop/src/lib/copper/command-contract.ts` and native modules under
`apps/desktop/electron/native/`.

Maintain this index when adding or moving relevant sources. Keep historical
plans distinguishable from implementation evidence.

## Product and agent guidance

- [README.md](../README.md)
- [AGENTS.md](../AGENTS.md)
- [CHANGELOG.md](../CHANGELOG.md)
- [PLAN.md](../PLAN.md) (historical intent, not baseline proof)
- [GitHub issues](https://github.com/antick/copper/issues) (verification gaps, not baseline proof)
- [SECURITY.md](../SECURITY.md)

## Architecture and release docs

- [docs/library.md](../docs/library.md)
- [docs/files.md](../docs/files.md)
- [docs/writing.md](../docs/writing.md)
- [docs/assistant.md](../docs/assistant.md)
- [docs/calendar.md](../docs/calendar.md)
- [docs/tasks.md](../docs/tasks.md)
- [docs/INSTALL.md](../docs/INSTALL.md)
- [docs/release/github.md](../docs/release/github.md)
- [docs/release/linux.md](../docs/release/linux.md)
- [docs/release/windows.md](../docs/release/windows.md)

## Vault and filesystem

- [Vault native service](../apps/desktop/electron/native/vaults.ts)
- [Path canonicalization](../apps/desktop/electron/native/path.ts)
- [File service](../apps/desktop/electron/native/files/service.ts)
- [Atomic writes](../apps/desktop/electron/native/atomic-write.ts)
- [Renderer vault API](../apps/desktop/src/lib/copper/vaults.ts)
- [Welcome and vault routes](../apps/desktop/src/routes/welcome.tsx)
- [Vault route](../apps/desktop/src/routes/vault/$vaultId.tsx)
- [Vault native tests](../apps/desktop/electron/native/vaults.test.ts)
- [Links after a rename](../apps/desktop/electron/native/note-links.ts)
- [Link rename tests](../apps/desktop/electron/native/note-links.test.ts)
- [Rename with links](../apps/desktop/electron/native/rename.ts) and [tests](../apps/desktop/electron/native/rename.test.ts)

## Notes workspace

- [App shell](../apps/desktop/src/components/shell/app-shell.tsx)
- [Notes workspace](../apps/desktop/src/components/shell/notes-workspace.tsx)
- [File tree](../apps/desktop/src/features/file-tree/file-tree.tsx)
- [Tab session](../apps/desktop/src/features/tabs/session-reducer.ts)
- [App shell tests](../apps/desktop/src/components/shell/app-shell.test.tsx)
- [Notes usability tests](../apps/desktop/src/components/shell/notes-usability.test.tsx)
- [Split editor session tests](../apps/desktop/src/features/tabs/split-session.test.ts)
- [Split editor workflow tests](../apps/desktop/src/components/shell/split-panes-workflow.test.tsx)
- [Note export document](../apps/desktop/src/features/export/note-export.ts)
- [Native note export and PDF rendering](../apps/desktop/electron/main/note-export.ts)
- [Note export workflow tests](../apps/desktop/src/components/shell/note-export-workflow.test.tsx)
- [Split pane divider](../apps/desktop/src/components/shell/split-divider.tsx)
- [Split pane geometry tests](../apps/desktop/src/components/shell/split-divider.test.ts)
- [Standalone export document](../apps/desktop/src/reader/export-document.ts)
- [Standalone export and reader share tests](../apps/desktop/src/reader/export-document.test.ts)
- [Note views model](../apps/desktop/src/lib/copper/note-views.ts)
- [Table and board views](../apps/desktop/src/features/note-views/note-table.tsx)
- [Folder looks](../apps/desktop/src/lib/copper/folder-styles.ts)

## Markdown editor

- [Copper editor](../apps/desktop/src/features/editor/copper-editor.tsx)
- [Document save queue](../apps/desktop/src/features/editor/document-save-queue.ts)
- [Live preview](../apps/desktop/src/features/editor/extensions/live-preview.ts)
- [Document persistence tests](../apps/desktop/src/features/editor/document-persistence.test.tsx)
- [Theme colors for syntax](../apps/desktop/src/features/editor/editor-highlight.ts)
- [Block moves](../apps/desktop/src/features/editor/extensions/block-move.ts)
- [Block move tests](../apps/desktop/src/features/editor/extensions/block-move.test.ts)
- [Slash menu](../apps/desktop/src/features/editor/extensions/slash-menu.ts)
- [Formatted paste](../apps/desktop/src/features/editor/extensions/rich-paste.ts)
- [Task boards in notes](../apps/desktop/shared/task-board.ts)
- [Task board tests](../apps/desktop/src/features/editor/task-board.test.ts)
- [Image sizes](../apps/desktop/shared/image-size.ts)
- [Frontmatter error tests](../apps/desktop/src/features/editor/frontmatter-problem.test.ts)

## Tasks

- [Task paths](../apps/desktop/shared/task-paths.ts)
- [Tasks service](../apps/desktop/electron/native/tasks/service.ts)
- [Project service](../apps/desktop/electron/native/tasks/project-service.ts)
- [Issue ids](../apps/desktop/electron/native/tasks/ids.ts)
- [Tasks workspace](../apps/desktop/src/features/tasks/tasks-workspace.tsx)
- [Issue board](../apps/desktop/src/features/tasks/issue-board.tsx)
- [Tasks service tests](../apps/desktop/electron/native/tasks/service.test.ts)
- [Tasks workspace tests](../apps/desktop/src/features/tasks/tasks-workspace.test.tsx)

## Assistant

- [Shared types, citations and answer cleanup](../apps/desktop/shared/assistant.ts)
- [Providers](../apps/desktop/electron/native/assistant/providers.ts) and [tests](../apps/desktop/electron/native/assistant/providers.test.ts)
- [ChatGPT sign-in](../apps/desktop/electron/native/assistant/chatgpt.ts) and [tests](../apps/desktop/electron/native/assistant/chatgpt.test.ts)
- [Claude Code](../apps/desktop/electron/native/assistant/claude-code.ts) and [tests](../apps/desktop/electron/native/assistant/claude-code.test.ts)
- [Config and secret storage tests](../apps/desktop/electron/native/assistant/storage.test.ts)
- [Web page reader tests](../apps/desktop/electron/native/assistant/page-text.test.ts)
- [Recap, citation and prompt tests](../apps/desktop/electron/native/assistant/recap.test.ts)
- [Main-process commands and scheduler](../apps/desktop/electron/main/assistant.ts)
- [Panel](../apps/desktop/src/features/assistant/assistant-panel.tsx) and [tests](../apps/desktop/src/features/assistant/assistant-panel.test.tsx)
- [Settings](../apps/desktop/src/features/assistant/assistant-settings.tsx)

## Library

- [Native library service](../apps/desktop/electron/native/library/library.ts)
- [Native library tests](../apps/desktop/electron/native/library/library.test.ts)
- [PDF reader](../apps/desktop/src/features/library/pdf-reader.tsx)
- [PDF reader tests](../apps/desktop/src/features/library/pdf-reader.test.tsx)
- [Highlights in Markdown](../apps/desktop/src/features/library/pdf-highlights.ts)
- [Web clip service](../apps/desktop/electron/native/library/web-clip.ts) and [tests](../apps/desktop/electron/native/library/web-clip.test.ts)
- [Guarded downloads](../apps/desktop/electron/native/web-fetch.ts)
- [Article extraction](../apps/desktop/src/features/library/clip-page.ts) and [tests](../apps/desktop/src/features/library/clip-page.test.ts)
- [Highlight tests](../apps/desktop/src/features/library/pdf-highlights.test.ts)

## Boards and sketches

- [Board view](../apps/desktop/src/features/boards/board-view.tsx)
- [Board view tests](../apps/desktop/src/features/boards/board-view.test.tsx)
- [Drawing saves](../apps/desktop/src/features/boards/use-drawing-file.ts)
- [Drawing save tests](../apps/desktop/src/features/boards/use-drawing-file.test.tsx)
- [Sketch view](../apps/desktop/src/features/sketch/sketch-view.tsx)
- [Sketch view tests](../apps/desktop/src/features/sketch/sketch-view.test.tsx)

## Journal

- [Markdown classification tests](../apps/desktop/src/features/journal/journal-model.test.ts)
- [Tasks discovery isolation tests](../apps/desktop/electron/native/tasks/nested-identity.test.ts)
- [Shared Journal paths, ids and parsing](../apps/desktop/shared/journal.ts)
- [Journal service](../apps/desktop/electron/native/journal/service.ts)
- [Journal workspace](../apps/desktop/src/features/journal/journal-workspace.tsx)
- [Journal model](../apps/desktop/src/features/journal/journal-model.ts)
- [Journal service tests](../apps/desktop/electron/native/journal/service.test.ts)
- [Journal workspace tests](../apps/desktop/src/features/journal/journal-workspace.test.tsx)
- [Journal conversion retry tests](../apps/desktop/electron/native/tasks/service.test.ts)
- [Watcher refresh tests](../apps/desktop/src/lib/copper/events.test.ts)
- [Notes backlink separation tests](../apps/desktop/electron/native/backlinks.test.ts)
- [Capture window](../apps/desktop/electron/main/capture.ts) and [tests](../apps/desktop/electron/main/capture.test.ts)
- [Capture editor](../apps/desktop/src/capture/capture-window.tsx) and [tests](../apps/desktop/src/capture/capture-window.test.tsx)
- [Month calendar](../apps/desktop/src/features/journal/journal-calendar.tsx)
- [Entry editor](../apps/desktop/src/features/journal/journal-editor.tsx)

## Search and index

- [Index schema](../apps/desktop/electron/native/index/schema.ts)
- [Indexer](../apps/desktop/electron/native/index/indexer.ts)
- [Search native](../apps/desktop/electron/native/search.ts)
- [Vault search dialog](../apps/desktop/src/components/ui/vault-search-dialog.tsx)
- [Indexer tests](../apps/desktop/electron/native/index/indexer.test.ts)

## Properties and backlinks

- [Frontmatter](../apps/desktop/electron/native/markdown/frontmatter.ts)
- [Properties](../apps/desktop/electron/native/files/properties.ts)
- [Backlinks](../apps/desktop/electron/native/backlinks.ts)
- [Properties panel](../apps/desktop/src/features/properties/properties-panel.tsx)
- [Suggestion source](../apps/desktop/electron/native/note-records.ts)

## Application shell

- [Workspace top bar](../apps/desktop/src/components/shell/workspace-top-bar.tsx)
- [Activity rail](../apps/desktop/src/components/shell/activity-rail.tsx)
- [Router](../apps/desktop/src/app/router.tsx)
- [Router tests](../apps/desktop/src/app/router.test.ts)

## Settings and session

- [Settings native](../apps/desktop/electron/native/settings.ts)
- [Settings provider](../apps/desktop/src/features/settings/settings-provider.tsx)
- [Appearance settings](../apps/desktop/src/routes/settings/appearance.tsx)
- [Settings tests](../apps/desktop/electron/native/settings.test.ts)

## Commands and IPC

- [Command contract](../apps/desktop/src/lib/copper/command-contract.ts)
- [Command registry](../apps/desktop/src/app/commands/registry.ts)
- [Main handlers](../apps/desktop/electron/main/handlers.ts)
- [Invoke tests](../apps/desktop/src/lib/copper/invoke.test.ts)

## Git integration

- [Git host](../apps/desktop/electron/native/git/host.ts)
- [Git publish](../apps/desktop/electron/native/git/publish.ts)
- [Git status UI](../apps/desktop/src/features/git/git-status-control.tsx)
- [Git publish tests](../apps/desktop/electron/native/git/publish.test.ts)

## Desktop platform

- [Main entry](../apps/desktop/electron/main/index.ts)
- [Preload](../apps/desktop/electron/preload/index.ts)
- [Watcher](../apps/desktop/electron/main/watch.ts)
- [Updater](../apps/desktop/electron/main/updater.ts)
- [Security](../apps/desktop/electron/main/security.ts)
- [Updater tests](../apps/desktop/electron/main/updater.test.ts)

## Landing site

- [Landing index](../apps/landing/src/pages/index.astro)
- [Site metadata](../apps/landing/src/lib/site.ts)
- [Landing tests](../apps/landing/tests/site.test.mjs)

## Capability specs (baseline)

- [vault](specs/vault/spec.md)
- [notes-workspace](specs/notes-workspace/spec.md)
- [link-map](specs/link-map/spec.md)
- [calculation-blocks](specs/calculation-blocks/spec.md)
- [markdown-editor](specs/markdown-editor/spec.md)
- [tasks](specs/tasks/spec.md)
- [journal](specs/journal/spec.md)
- [search-index](specs/search-index/spec.md)
- [properties-backlinks](specs/properties-backlinks/spec.md)
- [application-shell](specs/application-shell/spec.md)
- [settings-session](specs/settings-session/spec.md)
- [commands](specs/commands/spec.md)
- [git-integration](specs/git-integration/spec.md)
- [desktop-platform](specs/desktop-platform/spec.md)
- [landing-site](specs/landing-site/spec.md)
- [library](specs/library/spec.md)
- [assistant](specs/assistant/spec.md)
- [boards](specs/boards/spec.md)

## Document reader

- [Standalone launch and handoff](../apps/desktop/electron/main/viewer.ts)
- [Document validation and revision checks](../apps/desktop/electron/native/standalone.ts)
- [Shared reading surface](../apps/desktop/src/reader/reader.tsx)
- [Electron acceptance script](../apps/desktop/scripts/test-viewer.mjs)

## Focus

- [Timer model](../apps/desktop/shared/focus.ts) and [workspace](../apps/desktop/src/features/focus/workspace.tsx)
- [Vault storage](../apps/desktop/electron/native/focus.ts) and [desktop controls](../apps/desktop/electron/main/focus.ts)
- [Electron verification](../apps/desktop/scripts/test-focus.mjs)
- [Floating timer](../apps/desktop/mini.html) and [Focus regression tests](../apps/desktop/src/features/focus/workspace.test.tsx)
- [Desktop shortcut lifecycle tests](../apps/desktop/electron/main/focus.test.ts)
- [Shared native unload confirmation](../apps/desktop/electron/main/confirm-before-unload.ts) and [tests](../apps/desktop/electron/main/confirm-before-unload.test.ts)

## Linked notes, to-dos and history

- [Palette](../apps/desktop/src/components/ui/command-menu.tsx) and [tests](../apps/desktop/src/components/ui/command-menu.test.tsx)
- [Drawn tables](../apps/desktop/src/features/editor/extensions/tables.ts), [callouts](../apps/desktop/src/features/editor/extensions/quotes.ts), [link previews](../apps/desktop/src/features/editor/extensions/link-previews.ts) and [tests](../apps/desktop/src/features/editor/extensions/drawn-blocks.test.ts)
- [Format bar](../apps/desktop/src/features/editor/format-bar.tsx) and [tests](../apps/desktop/src/features/editor/format-bar.test.tsx)
- [Mentions](../apps/desktop/electron/native/mentions.ts) and [tests](../apps/desktop/electron/native/mentions.test.ts)
- [Note history](../apps/desktop/electron/native/git/history.ts), [tests](../apps/desktop/electron/native/git/history.test.ts) and [window](../apps/desktop/src/features/git/note-history-dialog.tsx)
- [To-do format](../apps/desktop/shared/note-todos.ts), [index and edits](../apps/desktop/electron/native/note-todos.ts), [tests](../apps/desktop/electron/native/note-todos.test.ts) and [view](../apps/desktop/src/features/note-todos/todos-pane.tsx)
- [Typed shortcuts](../apps/desktop/shared/quick-issue.ts) and [tests](../apps/desktop/src/features/tasks/quick-issue.test.ts)
- [Captured notes](../apps/desktop/electron/native/capture-note.ts) and [tests](../apps/desktop/electron/native/capture-note.test.ts)
- [Electron acceptance script](../apps/desktop/scripts/test-linked-notes.mjs)

## Calculations, command line and boards from outlines

- [Calculation parser](../apps/desktop/shared/calculate.ts) and [tests](../apps/desktop/src/features/editor/calculate.test.ts)
- [Answers in the editor](../apps/desktop/src/features/editor/extensions/calculations.ts), [offered text](../apps/desktop/src/features/editor/extensions/offers.ts) and [tests](../apps/desktop/src/features/editor/extensions/calculations.test.ts)
- [Code languages](../apps/desktop/src/features/editor/guess-language.ts) and [tests](../apps/desktop/src/features/editor/guess-language.test.ts)
- [Boxes, arrows and layout](../apps/desktop/shared/diagram.ts) and [tests](../apps/desktop/src/features/boards/diagram.test.ts)
- [Commands](../apps/desktop/electron/native/command-line/run.ts), [safe retries](../apps/desktop/electron/native/command-line/receipts.ts), [added command](../apps/desktop/electron/native/command-line/launcher.ts) and [tests](../apps/desktop/electron/native/command-line/run.test.ts)
- [User guide for the command line](../docs/command-line.md)
- [Electron acceptance script](../apps/desktop/scripts/test-command-line.mjs)

## Linked reading

- [Reader search and math anchors](../apps/desktop/src/reader/reader.test.tsx) and [queued passage checks](../apps/desktop/src/features/editor/passage-notes.test.tsx)
- [Pin path changes](../apps/desktop/src/features/editor/preview-path.ts) and [split-pane backlink updates](../apps/desktop/src/components/shell/split-panes-workflow.test.tsx)
- [Markdown heading positions](../apps/desktop/shared/heading-blocks.ts) and [index rebuild tests](../apps/desktop/electron/native/index/db.test.ts)
- [Long note section previews](../apps/desktop/src/features/editor/load-note-preview.test.ts)
- [Board column navigation](../apps/desktop/src/features/editor/task-board-card.test.tsx) and [pinned section previews](../apps/desktop/src/features/editor/pinned-previews.test.tsx)
- [Heading reference definitions](../apps/desktop/src/features/editor/extensions/note-headings.ts)
- [Markdown code and table cell handling](../apps/desktop/shared/note-links.ts) and [annotation recovery](../apps/desktop/src/features/editor/passage-review.ts)
- [Editor heading navigation](../apps/desktop/src/features/editor/extensions/note-tools.test.ts) and [outline reference counts](../apps/desktop/src/components/shell/search-history.test.tsx)
- [Backlink indexing tests](../apps/desktop/electron/native/backlinks.test.ts) and [reviewed rename tests](../apps/desktop/electron/native/note-links.test.ts)
- [Shared wiki target resolution](../apps/desktop/shared/link-resolver.ts), [case-sensitive index tests](../apps/desktop/electron/native/index/indexer.test.ts), [navigation tests](../apps/desktop/src/features/journal/journal-model.test.ts) and [rename collision tests](../apps/desktop/electron/native/note-links.test.ts)
- [Shared heading resolution](../apps/desktop/src/features/editor/heading-resolver.ts) and [reader navigation tests](../apps/desktop/src/reader/reader.test.tsx)

- [Split navigation](../apps/desktop/src/components/shell/split-panes-workflow.test.tsx), [section moves and annotations](../apps/desktop/src/features/editor/passage-notes.test.tsx) and [citation offsets](../apps/desktop/electron/native/backlinks.test.ts)

- [User guide](../docs/linked-reading.md)
- [Editor link targets](../apps/desktop/src/features/editor/extensions/link-clicks.ts) and [table alias preview tests](../apps/desktop/src/features/editor/pinned-previews.test.tsx)
- [Same-note search history](../apps/desktop/src/components/shell/search-history.test.tsx), [folded citations](../apps/desktop/src/reader/reader.test.tsx) and [split group behavior](../apps/desktop/src/features/tabs/split-session.test.ts)
- [Reading positions](../apps/desktop/src/features/editor/reading-location.ts) and [tests](../apps/desktop/src/features/editor/reading-location.test.ts)
- [Search previews](../apps/desktop/src/features/search/passage-preview.tsx), [backlink context](../apps/desktop/electron/native/backlinks.ts) and [pinned references](../apps/desktop/src/features/editor/pinned-previews.tsx)
- [Tab groups](../apps/desktop/shared/tab-group.ts) and [session tests](../apps/desktop/src/features/tabs/session-reducer.test.ts)
- [Folding](../apps/desktop/src/reader/sections.ts), [equation references](../apps/desktop/src/reader/equations.ts) and [reader tests](../apps/desktop/src/reader/reader.test.tsx)
- [Annotations](../apps/desktop/src/features/editor/passage-notes.ts), [review](../apps/desktop/src/features/editor/passage-review.ts) and [tests](../apps/desktop/src/features/editor/passage-notes.test.tsx)
- [Rename review and undo](../apps/desktop/electron/native/rename.ts), [tests](../apps/desktop/electron/native/rename.test.ts) and [folder export](../apps/desktop/src/features/export/export-dialog.tsx)
- [Heading labels](../apps/desktop/src/features/editor/heading-resolver.ts), [math block recognition](../apps/desktop/shared/heading-blocks.ts), [outline tests](../apps/desktop/src/components/shell/search-history.test.tsx) and [section attribution tests](../apps/desktop/electron/native/backlinks.test.ts)
- [Heading clipboard action](../apps/desktop/src/features/editor/copper-editor.tsx), [clipboard tests](../apps/desktop/src/components/shell/search-history.test.tsx) and [reader anchor clicks](../apps/desktop/src/reader/reader.test.tsx)
- [Local export anchors](../apps/desktop/src/reader/export-document.ts), [footnote IDs](../apps/desktop/src/reader/render.ts), [export tests](../apps/desktop/src/features/export/note-export.test.ts) and [outline tests](../apps/desktop/src/reader/reader.test.tsx)
- [Annotation moves](../apps/desktop/src/features/editor/passage-review.ts), [file operations](../apps/desktop/src/features/file-tree/mutations.ts) and [recovery tests](../apps/desktop/src/components/shell/note-tools-workflow.test.tsx)
- [Search positions](../apps/desktop/src/features/search/match-position.ts), [passage tests](../apps/desktop/src/features/editor/reading-location.test.ts), [citation indexing](../apps/desktop/electron/native/index/indexer.ts) and [outline navigation tests](../apps/desktop/src/components/shell/search-history.test.tsx)
- [Shared search terms](../apps/desktop/shared/search-terms.ts), [citation previews](../apps/desktop/src/features/backlinks/backlink-button.tsx) and [long citation tests](../apps/desktop/electron/native/backlinks.test.ts)
- [Reader search](../apps/desktop/src/features/editor/reading-location.ts), [display equation positions](../apps/desktop/src/reader/equations.ts) and [folded search tests](../apps/desktop/src/reader/reader.test.tsx)
- [Export heading IDs](../apps/desktop/src/reader/render.ts), [article rendering](../apps/desktop/src/reader/export-document.ts) and [wiki heading export tests](../apps/desktop/src/features/export/note-export.test.ts)

## Reading, writing and tool upgrades

- [Note syntax](../apps/desktop/shared/note-syntax.ts) and [render tests](../apps/desktop/src/reader/render.test.ts)
- [Reader changes and find](../apps/desktop/src/reader/changes.ts) and [tests](../apps/desktop/src/reader/reader.test.tsx)
- [Formulas and diagrams while writing](../apps/desktop/src/features/editor/extensions/live-blocks.ts) and [tests](../apps/desktop/src/features/editor/extensions/live-blocks.test.ts)
- [Table edits](../apps/desktop/shared/table-edit.ts) and [tests](../apps/desktop/src/features/editor/table-edit.test.ts)
- [Embedded notes](../apps/desktop/src/features/embeds/embed-view.ts) and [tests](../apps/desktop/src/features/embeds/embeds.test.ts)
- [Paragraph links](../apps/desktop/src/features/editor/extensions/paragraph-completions.ts) and [tests](../apps/desktop/src/features/editor/extensions/paragraph-completions.test.ts)
- [Paragraphs, map, property names and unused images, native](../apps/desktop/electron/native/link-map.ts) and [tests](../apps/desktop/electron/native/vault-tools.test.ts)
- [Map](../apps/desktop/src/features/link-map/link-map-pane.tsx) and [tests](../apps/desktop/src/features/link-map/link-map.test.tsx)
- [Properties page](../apps/desktop/src/features/properties/properties-page.tsx) and [tests](../apps/desktop/src/features/properties/properties-page.test.tsx)
- [Unused images](../apps/desktop/src/features/unused-images/unused-images-dialog.tsx) and [tests](../apps/desktop/src/features/unused-images/unused-images.test.tsx)
- [Recent tabs](../apps/desktop/src/features/tabs/recent-tabs.tsx) and [tests](../apps/desktop/src/features/tabs/recent-tabs.test.tsx)
- [Closed tabs](../apps/desktop/src/features/tabs/session-reducer.ts) and [tests](../apps/desktop/src/features/tabs/closed-tabs.test.ts)
- [Passage search](../apps/desktop/electron/native/passage-search.ts) and [tests](../apps/desktop/electron/native/passage-search.test.ts)
- [Vault search window](../apps/desktop/src/components/ui/vault-search-dialog.tsx) and [tests](../apps/desktop/src/components/ui/vault-search-dialog.test.tsx)
- [Calculation blocks](../apps/desktop/src/features/editor/extensions/calc-blocks.ts) and [tests](../apps/desktop/src/features/editor/extensions/calc-blocks.test.ts)
- [Currency rates](../apps/desktop/electron/native/currency-rates.ts) and [tests](../apps/desktop/electron/native/currency-rates.test.ts)
- [Focus plans](../apps/desktop/src/features/focus/plans.tsx) and [tests](../apps/desktop/src/features/focus/plans.test.tsx)
- [Board clipboard, guides and pictures](../apps/desktop/src/features/boards/board-picture.ts) and [tests](../apps/desktop/src/features/boards/board-tools.test.ts)
- [PDF areas](../apps/desktop/src/features/library/pdf-area.ts) and [tests](../apps/desktop/src/features/library/pdf-reader.test.tsx)
- [What is new](../apps/desktop/src/features/updates/whats-new.tsx) and [tests](../apps/desktop/src/features/updates/whats-new.test.tsx)
- [Accent color](../apps/desktop/shared/accent-color.ts) and [tests](../apps/desktop/src/features/settings/accent-picker.test.tsx)

## Calendar

- [Calendar file format](../apps/desktop/shared/calendar.ts)
- [Calendar file tests](../apps/desktop/electron/native/calendar-file.test.ts)
- [Calendar service](../apps/desktop/electron/native/calendar.ts)
- [Calendar and reminder tests](../apps/desktop/electron/native/calendar.test.ts)
- [Reminders](../apps/desktop/shared/reminders.ts)
- [Calendar workspace](../apps/desktop/src/features/calendar/calendar-workspace.tsx)
- [PDF text worker](../apps/desktop/electron/native/index/pdf-text-worker.ts) and [PDF search tests](../apps/desktop/electron/native/pdf-search.test.ts)
- [Reading list](../apps/desktop/electron/native/library/reading-list.ts), [its page](../apps/desktop/src/features/library/reading-page.tsx) and [tests](../apps/desktop/src/features/library/reading-list.test.tsx)
- [Read aloud](../apps/desktop/src/features/read-aloud/player.ts) and [tests](../apps/desktop/src/features/read-aloud/read-aloud.test.tsx)
- [Speech model](../apps/desktop/electron/native/speech/model.ts) and [tests](../apps/desktop/electron/native/speech/model.test.ts)
- [Recordings as text](../apps/desktop/src/features/media/transcribe.ts) and [tests](../apps/desktop/src/features/media/transcribe.test.tsx)
- [Joining lists of two computers](../apps/desktop/electron/native/git/merge-data.ts), tested in [lock tests](../apps/desktop/electron/native/locks.test.ts)
- [Lock checks](../apps/desktop/electron/native/locks.ts) and [tests](../apps/desktop/electron/native/locks.test.ts)
- [Lock controls](../apps/desktop/src/features/locks/lock-bar.tsx)
- [Folder templates](../apps/desktop/src/lib/copper/folder-templates.ts) and [tests](../apps/desktop/src/lib/copper/folder-templates.test.ts)
- [Cards](../apps/desktop/src/features/note-views/note-cards.tsx) and [tests](../apps/desktop/src/features/note-views/note-cards.test.tsx)
- [Column summary](../apps/desktop/shared/csv-summary.ts), [clean up](../apps/desktop/shared/csv-clean.ts) and [tests](../apps/desktop/src/features/data-files/csv-clean.test.ts)
- [Folder tool tests](../apps/desktop/src/components/shell/folder-tools-workflow.test.tsx)
- [Today sections](../apps/desktop/src/features/calendar/today-sections.tsx) and [tests](../apps/desktop/src/features/calendar/today-sections.test.tsx)
- [Habit rules](../apps/desktop/shared/habits.ts), [section on Today](../apps/desktop/src/features/habits/habits-section.tsx) and [file tests](../apps/desktop/electron/native/habits.test.ts)
- [Review schedule](../apps/desktop/shared/note-review.ts), [review page](../apps/desktop/src/features/review/review-pane.tsx) and [file tests](../apps/desktop/electron/native/review.test.ts)
- [Week of daily notes](../apps/desktop/src/features/daily-week)
- [Review, habits and week tests](../apps/desktop/src/components/shell/remember-workflow.test.tsx)
- [Calendar tests](../apps/desktop/src/features/calendar/calendar.test.tsx)

## Combined notes

- [Outline of a combined note](../apps/desktop/shared/note-parts.ts)
- [Outline tests](../apps/desktop/electron/native/note-parts.test.ts)
- [Combined page](../apps/desktop/src/features/combined/combined-pane.tsx)
- [Combined page tests](../apps/desktop/src/features/combined/combined.test.tsx)

## Vault import

- [Vault check](../apps/desktop/electron/native/vault-check.ts)
- [Vault check tests](../apps/desktop/electron/native/vault-check.test.ts)
- [Vault check dialog](../apps/desktop/src/features/vault-check/vault-check-dialog.tsx)

## Files, windows and exports added with search, files and editing

- [Search language](../apps/desktop/shared/note-query.ts)
- [Live lists](../apps/desktop/shared/live-list.ts)
- [Vault tags](../apps/desktop/electron/native/vault-tags.ts)
- [Versions without Git](../apps/desktop/electron/native/note-versions.ts)
- [AI exclusions](../apps/desktop/electron/native/assistant/exclusions.ts)
- [MCP server](../apps/desktop/electron/native/command-line/mcp.ts)
- [MCP tests](../apps/desktop/electron/native/command-line/mcp.test.ts)
- [Open and export commands](../apps/desktop/electron/native/command-line/app-commands.ts)
- [Terminal exports](../apps/desktop/electron/main/export-job.ts)
- [Note windows](../apps/desktop/electron/main/note-window.ts)
- [Note window check in the real app](../apps/desktop/scripts/test-note-windows.mjs)
- [Window place](../apps/desktop/electron/main/window-state.ts)
- [Word export](../apps/desktop/src/features/export/docx-export.ts)
- [ePub export](../apps/desktop/src/features/export/epub-export.ts)
- [Website export](../apps/desktop/src/features/export/site-export.ts)
- [Export format tests](../apps/desktop/src/features/export/more-formats.test.ts)
- [Own themes](../apps/desktop/shared/own-theme.ts)
- [Tab layouts](../apps/desktop/shared/tab-layouts.ts)
- [Settings transfer](../apps/desktop/electron/native/settings-transfer.ts)

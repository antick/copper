# Tasks

## 1. Export document

- [x] 1.1 Add a renderer module that builds a standalone export document (front matter removed, title heading, wiki-link text, Mermaid as SVG, MathML only, Vault images as data URLs, inline styles, no scripts); verify with unit tests.
- [x] 1.2 Read the current content after flushing open documents and prefer a remaining recovery draft; verify with a unit test.

## 2. Native export command

- [x] 2.1 Add the validated `export_note` IPC command with save dialog, forced extension and HTML writing; verify with command-contract tests.
- [x] 2.2 Render PDFs in an isolated hidden window from a temporary file and remove the file afterwards; verify with a main-process unit test of the window options and request filter.

## 3. Entry points and feedback

- [x] 3.1 Add Export as PDF and Export as HTML to the note's More file actions menu and to the command palette for Markdown notes; verify with component tests.
- [x] 3.2 Show saved, canceled and failed outcomes in a polite status message; verify with a component test.

## 4. Verification and docs

- [x] 4.1 Run focused tests, the frontend and native test suites, typecheck, Biome, the production web build and `git diff --check`; record results.
- [ ] 4.2 Exercise PDF and HTML export in the Electron app with a demo note containing an image, code, math and a diagram.
- [ ] 4.3 Update the CHANGELOG, run `pnpm run specs:check`, sync the accepted spec delta and maintain the baseline inventory.

## Workflow follow-up

- Archive the change after verification and sync are complete.

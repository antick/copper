## 1. Writing

- [x] 1.1 Calculation parser with units, names and functions; tests
- [x] 1.2 Answers in the editor that follow their numbers; tests
- [x] 1.3 Code language suggestions; tests

## 2. Capture

- [x] 2.1 Copied text from a button or at the start; tests

## 3. Boards

- [x] 3.1 Outline reader and layout; tests
- [x] 3.2 Board from the open note, by outline and by assistant; tests

## 4. Command line

- [x] 4.1 Keep an index that another process uses; tests
- [x] 4.2 Read and add commands with JSON and safe retries; tests
- [x] 4.3 Settings for the `copper` command; tests

## 5. Finish

- [x] 5.1 Electron acceptance, appearance check, full checks, docs, changelog, inventory and spec sync

## Verification evidence

- Desktop Vitest: renderer and native suites passed, with four platform-dependent skips.
- `apps/desktop/scripts/test-command-line.mjs` passed on Linux with a real app, Vault and index: six
  commands at once beside the open app, pipes, no display, the added command, calculations, a board from
  an outline and copied text.
- Not checked: macOS, packaged builds, screen readers and a real model for the assistant's boards.

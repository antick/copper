## 1. Finding and linking

- [x] 1.1 One palette with groups, arrow keys, text matches and Create note; tests
- [x] 1.2 Link previews in the editor; tests
- [x] 1.3 Unlinked mentions with Link and Link all; tests

## 2. Writing

- [x] 2.1 Tables drawn while writing; tests
- [x] 2.2 Callouts styled while writing; tests

## 3. Version history

- [x] 3.1 Read a note's commits and versions, across renames; tests
- [x] 3.2 History dialog with changes, full text, restore and undo; tests

## 4. To-dos

- [x] 4.1 Index note checkboxes with due date and priority; tests
- [x] 4.2 Change one line safely and turn a to-do into an issue; tests
- [x] 4.3 To-dos view with Today, Upcoming, All and Done; tests

## 5. Capture and issues

- [x] 5.1 Typed due date, priority and labels in new issues; tests
- [x] 5.2 Capture to a note or an issue; tests
- [x] 5.3 Undo after a status change; tests

## 6. Appearance

- [x] 6.1 Note list details, issue toolbar, status and priority marks, content surface
- [x] 6.2 Check light and dark themes and small windows in the browser preview

## 7. Finish

- [x] 7.1 Full checks, changelog, inventory and spec sync

## Verification evidence

- Desktop Vitest: 957 renderer and 488 native tests passed, with four platform-dependent skips.
- `node scripts/test-linked-notes.mjs` passed on Linux against real files, the SQLite index and a
  Git repository: palette, mentions, editor, to-dos, history and capture.
- Chromium preview: Notes, To-dos, Tasks, Journal and Focus in light, and Notes and Journal in
  dark, down to a window of 820 by 640.
- Not checked: macOS and Windows, packaged builds, and screen readers.

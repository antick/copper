# Existing-product baseline

## Provenance

Created from freshly fetched `origin/main` at
`3d3924ea2e223c2c12b786827aed6aa308102cfa` on 2026-10-30.
The adoption branch `chore/openspec` was created from that revision.
No production vaults, private user data or release signing artifacts were imported.

This is a source-inspected baseline of core contracts. References to tests mean
existing coverage was identified, not that every test or packaged desktop workflow passed
in this adoption. See the PR validation report for commands actually run.

## Coverage

| Existing area | Baseline spec | Remaining depth to audit |
| --- | --- | --- |
| Vault open, recents, tree | vault | Full permission revocation, cross-platform path edge cases |
| Notes shell, tab groups, file tree, split editor, linked reading, passage review, combined export | notes-workspace | Every tree mutation, archive view and pinned workflow; split editor, export, saved views and hidden folders on macOS and Windows |
| Markdown editor and saves | markdown-editor | Every extension, performance mode and conflict branch; clipboard formats from other apps on macOS and Windows |
| Tasks issues, projects, board | tasks | Full recurrence, comments, attachments and signed macOS board acceptance |
| Journal entries, tags, views | journal | Interactive desktop acceptance on each platform and very large journals |
| Link map | link-map | Very large Vaults on a slow computer; screen reader acceptance |
| Calculation blocks | calculation-blocks | Questions with real assistant accounts, checked only with a stand-in reply |
| Search and SQLite index | search-index | Reindex failure recovery and large vault performance gates |
| Properties and backlinks | properties-backlinks | Every property type and link variant in live preview |
| Shared shell and routing | application-shell | Full keyboard map, transparency and responsive overflow |
| Settings and session | settings-session | Every settings route and migration of legacy session fields |
| Commands and palette | commands | Complete shortcut matrix across Notes and Tasks |
| Git publish in vault | git-integration | Live remote credentials, trust prompts and case renames |
| Electron IPC, watcher, updates | desktop-platform | Packaged update acceptance on every release platform; Stay on top and the capture shortcut on each window manager |
| PDF Library, reader, highlights | library | Very large and scanned PDFs in the packaged app; rotated pages with saved areas |
| Boards and sketches | boards | Save dialog of board pictures on macOS and Windows, touch and pen input, very large drawings |
| Calendar, events, reminders | calendar | Notifications on each platform; calendars from other apps with their own time zone definitions; very large calendars |
| Several notes as one page | combined-notes | Hundreds of notes on a slow computer; screen reader acceptance |
| Vault check and settings of another app | vault-import | Very large Vaults; settings of older versions of the other app |
| Word, ePub and website export | document-reader | Acceptance in Microsoft Word and in e-book readers |
| Floating note, note windows, tray, links from other apps, recordings | desktop-platform, notes-workspace | Packaged acceptance on macOS and Windows: tray, Dock and taskbar menus, `copper://` registration, screen sharing protection, microphone permission |
| Assistant | assistant | Real ChatGPT, Claude and API key accounts: checked only with stand-in servers |
| Habits and note review | habits, note-review | Two computers that change the files at the same time; questions with a real assistant account; the week starts on Sunday everywhere |
| Read aloud | library | Real voices on macOS, Windows and Linux: checked only with stand-in voices |
| Recordings as text | notes-workspace | Checked in the packaged app on Linux only; long recordings and more languages |
| Text of PDFs in search | search-index | Very large Libraries on a slow computer; the command line and other AI apps do not search it |
| Locks | vault | Short file names on Windows and network drives |
| Issues for AI tools | tasks, assistant | Real AI apps over MCP: checked only with test messages |
| Marketing site | landing-site | Accessibility, responsive layout and download link policy |

Detailed product intent in `PLAN.md` and release checklists in
[GitHub issues](https://github.com/antick/copper/issues) remain
indexed in [source-inventory.md](source-inventory.md). Being indexed is not
equivalent to being fully specified or behaviorally verified.

## Known documentation conflicts

- `PLAN.md` describes an earlier Tauri-oriented architecture. The shipped product
  is Electron with the layout documented in `README.md` and `apps/desktop/`.
- [GitHub issues](https://github.com/antick/copper/issues) list signed macOS acceptance and
  verification gaps. Those items are
  not baseline requirements until recorded in specs after verified implementation.

The adoption does not rewrite those historical documents wholesale. When changing
an affected area, reconcile live docs with verified code and update the spec and
this gap record together.

## Completing and maintaining the baseline

For each row above, expand the named depth into observable requirements and
success, conflict, failure and recovery scenarios. Attach implementation and test
references in the source inventory. Add missing behavior tests before claiming
coverage. Mark an area fully audited only with recorded evidence; do not mass-convert
old plan tasks into completed requirements. Keep proposed improvements in `changes/`,
separate from what the current system actually does.

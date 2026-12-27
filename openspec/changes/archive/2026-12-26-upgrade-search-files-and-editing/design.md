## Context

Copper saves Markdown in the user's Vault and keeps a disposable SQLite index in application data. The renderer reaches files only through validated commands in the main process. All new features keep those two boundaries.

## Decisions

### Files stay the source of truth
A save keeps the file's permissions, line endings and byte order mark. Features never write a note that the user did not change. Extra data that belongs to a Vault goes in `.copper/` as JSON, keyed by note path with quoted context, so notes stay clean and data travels with the Vault. Renames in Copper move it.

### One query language
Search, live lists and saved views use one parser in `shared/`. Filters are words such as `tag:work`, not symbols. The main process compiles a query to SQL over the index. Unknown filters are treated as text and named in the result, so a mistake is visible.

### Index
Text goes through the same folding for indexing and searching. Runs of Han, Kana, Hangul, Thai, Lao, Khmer and Burmese are stored as overlapping pairs, so a word in the middle of a sentence is found without a dictionary. The index is rebuilt once on upgrade.

### Local history
Version history without Git is kept in application data, not in the Vault, with a limit per note. It does not replace Git history; the dialog shows both.

### AI
AI features send only what the user approved. Excluded folders and tags apply before any request, in the main process. Models get no tools inside Copper. MCP is a separate, off by default way in for other apps, and it keeps a version of each note before it changes it.

### Dependencies
Only MIT compatible open source packages with pinned versions.

## Risks

- The change is large. Each group lands as separate commits with its own tests, and the app stays usable after each one.
- macOS and Windows behavior is covered by tests on Linux where the difference can be simulated. Interactive acceptance on those systems stays open and is recorded in the baseline.
- Real AI accounts are not used in tests.

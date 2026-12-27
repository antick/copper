## Why

Tasks cannot repeat, nest or wait for each other. The PDF reader loses your place, and search does not see the text of a PDF. Notes are written and then forgotten. AI tools can add an issue but cannot work on one or ask about it.

## What Changes

Thirty features in five groups. `tasks.md` lists them all.

- **Tasks**: repeating issues and to-dos, sub-issues, blocked issues, a Ready now filter, more filters with saved views, a planned date, project review, an activity history and more values in the capture line.
- **PDF and reading**: a reading ruler, dark pages, two places at once, back and forward, link previews, PDF text in Vault search, highlight colors, a reading list and read aloud.
- **Remember**: note review at growing intervals, habits, a week page for daily notes and a Today page that the user can arrange.
- **Notes and files**: locks, a template for each folder, cards, recordings as text, and a summary and cleanup for CSV files.
- **AI tools**: list, change and claim issues from the command line and MCP, and a page with what waits on the user.

## Capabilities

### New Capabilities

- `habits`: check-ins with streaks
- `note-review`: notes that come back at growing intervals

### Modified Capabilities

- `tasks`, `library`, `search-index`, `calendar`, `notes-workspace`, `document-reader`, `vault`, `assistant`

## Impact

Main process, preload contract, renderer, command line, MCP and the local index, which is rebuilt once. New data in a Vault lives in the frontmatter of the file it describes or in `.copper/`. Turning recordings into text downloads an open speech model once, after the user agrees. Nothing else uses the network.

## Non-goals

Sync, mobile apps, web publishing, team features, spreadsheet formulas, code execution, feeds and AI that acts without being asked.

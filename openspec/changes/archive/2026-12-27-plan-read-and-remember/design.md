## Context

Files in the Vault are the source of truth, the SQLite index is disposable, and the renderer reaches files only through validated commands. These features keep those boundaries.

## Decisions

### Issue fields
New frontmatter keys are written only when they have a value, so an issue that uses none of them stays byte for byte the same: `parent` (an id), `blocked_by` (ids), `planned` (a day), `repeat` (text), `estimate` (minutes), `claimed_by`, `claimed_at` and `waiting`. The index keeps them in one JSON column. A loop of parents or blocks is refused in the main process. Another program can still write one into a file, so every reader ends a search at an issue it has seen. An estimate used to live only in `.copper/focus.json`. It moves to the issue when it is changed, and an old one still shows.

### One grammar for repeats
`shared/repeat.ts` reads and writes `every 2 weeks`, `every weekday`, `every month on the last day` and `every week on monday, thursday`, with `when done` at the end to count from the day of completion. Issues, to-dos (`[repeat:: every week]`) and project reviews use it. The text is readable in any editor. Copper keeps text it does not understand and says so.

Finishing a repeating issue creates the next one in the same command: new id, dates moved by the same distance, checklist unticked, comments left out. The finished issue loses its `repeat`, so finishing it twice adds nothing. A to-do gets its next line above the finished one.

### Activity
Each change of an issue adds a line of JSON to `.copper/tasks/activity/<id>.jsonl`: time, who, field, old and new value. It is a side file, because a list that only grows would hide the issue in its own frontmatter. A failed write of the history never fails the change. "Who" is the user or the name of the program that made the change.

### Planned and due
A planned day that has passed counts as today and says which day it was. Nothing is written for that. Only the due date can be overdue.

### Destinations in Tasks
All issues stays the only built-in entry of the sidebar. Saved views are user-managed and live in the session of the Vault, like pinned projects. Project review opens from the Projects heading and Today. Waiting on you opens from Today and from a badge on the Tasks icon.

### PDF
The ruler, page colors, panes, history and previews are view state of the reader and never change the file. Page colors are a preference. A highlight keeps its color in its link: `paper.pdf#page=4&color=green`. A link without a color is yellow.

PDF text is read outside the main thread, page by page, and stored only in the index. A large or damaged PDF never holds up the index of notes.

### Reading list
The state is a property of the companion or clipped note: `reading: unread`, `reading` or `done`. How far the user got is kept on this computer, because a page number that changes all the time does not belong in a synced file.

### Note review and habits
Schedules live in `.copper/review.json` and check-ins in `.copper/habits.json`. Both carry a revision, so a newer file from another computer is never overwritten. Entries follow renames in Copper. Review uses four answers with fixed growth, not a trained model. A question from AI is off by default and obeys the AI exclusions.

### Locks
`.copper/locks.json` lists locked files and folders. The main process refuses every write, move and deletion for them, also from the command line and MCP. A folder that holds a locked file cannot be moved or deleted. A rename elsewhere leaves a locked note as it is and names it. Other programs can still change the file.

### Folder templates and Today
Both are session state of the Vault, like folder icons. The nearest folder with a template wins.

### Recordings as text
An open speech model runs on this computer. The user agrees to the download, which is checked against a pinned hash and kept in application data. Text goes under the recording with a time for each part.

### Agents
The command line and MCP share one service for issues. MCP keeps its present modes: read, or read and change. Claiming is one step under the lock for new issues, so two programs cannot both succeed. A claim never expires by itself; the user can release it. A question or a request for a check is stored in `waiting`, and the answer becomes a comment.

## Risks

- Real AI accounts, macOS and Windows are not available here. Those checks stay open in the baseline.
- Speech quality depends on the voices and the computer.

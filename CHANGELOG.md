# Changelog

## 0.5.0 — 2026-12-28

### Added

- **Repeat issues and to-dos.** Finish one and Copper adds the next, with new dates and an unticked checklist. In a note, write `[repeat:: every week]`. See [docs/tasks.md](docs/tasks.md).
- Split an issue into sub-issues, and say which issues block it. The list folds sub-issues and marks blocked work.
- **Ready now** shows only issues that you can start. Filter issues by priority, label, project, due date and plan, and keep the filters as a view in the sidebar.
- Plan a day for an issue apart from its due date. A missed plan moves to today and does not look overdue.
- **Project review** reminds you to look at each project as often as you choose, and tells you when it has no next step.
- An issue shows who changed it and when.
- Type a project, a planned day, an estimate and a repeat at the end of a new issue's title, such as `Order paper ::Garden plan ~45m every 2 weeks`. Quick capture reads them too.
- **Review notes** so that you remember them. A note comes back after a longer time with each good answer. This works without AI, and AI can ask you a question about each note if you turn it on.
- **Habits** on Today, with a streak and the last seven days. They can be for every day, some weekdays, a number of times in a week or every few days.
- Read and write the daily notes of a week on one page.
- Hide and reorder the sections of **Today**. It now also shows planned issues, notes and projects to review, and what waits on you.
- Vault search finds **words inside PDFs**. A result names the page and opens it with the words marked.
- A **reading list** shows your PDFs and clipped pages with how far you got, so that you can go on where you stopped.
- Copper can **read notes aloud** with the voices on your computer, and marks each sentence.
- Turn a **recording into text** below it in the note. It works on your computer after one 78 MB download, and a click on a time plays from there.
- **Lock** a note, file or folder so that Copper, its command line and connected AI tools can't change, move or delete it until you unlock it. Other programs can still change the file. See [docs/files.md](docs/files.md).
- Choose a **template for a folder**. New notes there and in the folders below start from it.
- Show a folder or saved view as **cards** with the first picture, the start of the text and tags.
- See what a CSV column holds: its kind, empty and different values, smallest, largest, average, total and spread.
- **Clean up** a CSV file: remove repeated rows, trim spaces or split a column. You see the change first and can undo it in one step.
- Read a PDF line by line with a **reading ruler**. It dims what comes next, follows columns and moves with the arrow keys.
- Show PDF pages in **dark colors**. Photos keep their colors, and files, saved pictures and exports stay the same.
- Keep two places of a PDF open beside each other, each with its own page, zoom and search.
- Go back to where you were in a PDF after a link, a contents entry, a search or a highlight, with the buttons or `Alt+Left` and `Alt+Right`.
- Rest on a link in a PDF to see where it goes, then go there or open it beside your page.
- Highlight PDFs in yellow, green, blue or pink, and filter the list by color. Highlights you already have stay yellow.
- Let AI tools work on issues with `copper issue` or MCP. A tool claims an issue, so that no other takes it. **Waiting on you** collects their questions and finished work.
- **Search for all words.** A search lists notes that hold every word, best match first. When no note has them all, Copper offers notes with any of them. Search also finds other forms of a word, synonyms of your Vault, and words in Chinese, Japanese and other languages without spaces.
- Narrow a search with filters such as `tag:work`, `folder:Projects`, `has:todo`, `changed:7d`, `-word` and `OR`. **Filters** builds them for you. Open all results on one page.
- Put a live list of notes in a note with a `query` block. It follows your notes, and exports keep the results.
- See your tags as a tree, click one to search, and rename a tag in every note with one undo.
- The file tree lists every file. Files that Copper can't show get a page with buttons for another app and the folder. Select several files to move, archive or trash them, and undo a move.
- Sort, filter and edit CSV and TSV files as tables, and choose the sign between the cells. Fold and search JSON and YAML files as trees.
- Play sound and video, also inside notes. Look at pictures, also SVG, with zoom and the next and previous picture. Show PDF pages, boards and data files in a note with `![[file]]`.
- Open and save drawings in `.excalidraw.md` files.
- Copper keeps up to 50 earlier versions of a note for 90 days, also without Git.
- Change any shortcut in **Settings → Hotkeys** and see all keys on one sheet. Vim keys are an option.
- Write with several cursors, zoom into a section, narrow a note to chosen lines, and see source and preview side by side. Folds are still there when you open a note again.
- Drag table rows and columns, select several cells, and copy to and from spreadsheets.
- **Check note** finds broken links, missing pictures and Markdown mistakes, and corrects what it can.
- Move a section to another note, split a note at its headings, or merge two notes. Links and footnotes follow.
- A bar over selected text, a link popup, a picture menu, a visual formula editor, emoji after `:`, footnote previews, color swatches and commands for case, highlight and copying as Markdown, text or HTML.
- Templates can ask questions and leave out parts by the answers.
- Keep several versions of a phrase, set text aside in **Cuts** and see comments in the margin. They are saved in the Vault and don't change your Markdown.
- Check your writing for long sentences, repeated words and more without AI.
- Choose folders and tags that AI never gets, and look at each request before it goes out. Ask questions about chosen notes, review changes to a whole note one by one, and get drafts and ideas. A style note tells AI how you write. Shorten text by an amount with a slider.
- Let other AI apps read your notes through MCP. This is off until you turn it on. Changes need a separate choice, and Copper keeps the version from before each one. Folders can be only for reading.
- Open a note in its own window, or float one over other apps with a shortcut. Copper can start with the computer.
- **Open today's note** makes a daily note from a template. **Private mode** blurs all but the sentence you write. Set a daily word goal. Keep Copper out of screen sharing on macOS and Windows.
- **Calendar** shows events, due issues and to-dos, time blocks and Journal entries in a week or a month. Drag to change a date. Events are plain `.ics` files with repeats and reminders. **Today** shows the day at a glance. See [docs/calendar.md](docs/calendar.md).
- **Write as one page** edits many notes as one long page. Each one stays in its own file, and an outline plans their order. See [docs/writing.md](docs/writing.md#write-several-notes-as-one-page).
- Export to Word, ePub and a linked website as well as PDF and HTML. Choose a page, manuscript or book style with a preview, and start a note with a contents list.
- `copper export` and `copper open` work from the terminal, and `copper://` links open notes from other apps.
- Copper remembers the size and place of its window. Save named sets of tabs with **Tab layouts…**.
- Set the text width and code size, justify text and reduce motion. Choose a high contrast theme, or make a theme from four colors.
- **Check this Vault…** says what works in a Vault from another notes app and brings over its settings. A getting started note shows you around.
- Move your settings to another computer in one file from **Settings → About & Diagnostics**.
- Record sound in a note, also for hours and while you work in other notes. Show a note's properties as a fact card with a `card` block, and open recent notes from the Dock, the taskbar or the tray. Copper says when you clip a page that you saved before.
- Reading mode shows wiki links, `==highlights==`, sized pictures such as `![[map.png|300]]` and keyboard keys. It hides `%%comments%%` and block ids.
- When another app changes the file you read, Copper keeps your place, marks what changed and goes to a change you can't see.
- Find in reading mode marks every match, counts them and goes both ways. `Ctrl` or `⌘` with `+`, `-` and `0` changes only the text size.
- Diagrams use your theme's colors, explain a mistake above their code, and let you copy or show the code. Copy pictures with one click, and number the lines of code.
- Files opened outside a Vault show their properties.
- Formulas and diagrams are drawn while you write. Click one to edit it. The last correct drawing stays while you type.
- Edit a table cell by clicking it. `Tab` goes to the next cell and adds a row after the last one. Right-click a cell to add, delete or align rows and columns, or to edit the Markdown.
- The `/` menu adds callouts, formulas, diagrams, footnotes, pictures, links, calculations and a `[toc]` list of headings.
- Footnotes number themselves. Type `\` in a formula to pick a command. Brackets, quotes and backticks close themselves.
- Copper checks spelling, counts words in the status bar, copies with formatting for other apps and shows Arabic, Hebrew and Persian from right to left. Turn off spelling in Settings → Editor.
- Show a note, a section or a paragraph inside another note with `![[Note]]`, `![[Note#Heading]]` or `![[Note#^id]]`. The text follows its source, and exports include it.
- Type `((` to search for a paragraph and link to it. Copper adds a short id to the end of that paragraph.
- Open **Map** in the sidebar to see all notes, boards and links. Search it, or hide boards and notes without links. The map button in the Properties pane shows the links of the open note.
- **Open all properties** lists each property name with its values and notes. Rename a property in all notes and saved views at one time, and undo it.
- **Find unused images…** lists pictures that nothing in the Vault names and moves the chosen ones to the Trash.
- Hold `Ctrl` and press `Tab` to see your open tabs, last used first. Release `Ctrl` to open the chosen one. On Windows and Linux, `Ctrl+PageDown` and `Ctrl+PageUp` now go to the next and previous tab.
- Tabs with the same file name show their folder. Close a tab with the middle mouse button, close the other tabs or the ones to the right from a tab's menu, and bring tabs back with **Reopen closed tab**.
- Quick open puts a note in the usual tab with `Enter`, in a new tab with `Ctrl` or `⌘` and `Enter`, or to the side with `Alt+Enter`.
- Vault search lists every matching line below its note, with its heading and line number. It also finds words on boards, and can match case, whole words or a regular expression.
- Add a **Calculation** from the `/` menu to write several sums. Each line shows its answer while you type, `total` and `average` read the lines above, and a click copies an answer. Only what you type is saved, and reading mode and exports show the answers.
- Calculations read names of several words, `10% off 250`, `5% on 200`, `15 as % of 60`, `5k`, `3 million`, rates such as `$25/h * 8 h`, and `255 in hex`. Copper suggests names with their values.
- Turn on **Currency rates** in Settings → Editor to convert money, such as `€100 in USD`. Copper stores the rate in the line, so the answer never changes later.
- Start a line of a calculation with `?` to write a question, and choose **Ask AI** to turn it into a formula. Copper works out the answer itself.
- Make your own Focus plans, such as 50 minutes of focus, a 10 minute break and 50 more minutes. Reorder, duplicate and rename them in Focus → Settings. End a step early and go on with the next one. The timer shows every step of the plan or Pomodoro, and the notification names the next one.
- Let breaks or focus start by themselves in Focus → Settings, and choose a sound for the end of a step and of a plan. These are off until you turn them on.
- Copy, cut, paste and duplicate board cards with the arrows between them, also between boards. Text from another app becomes a card.
- Board cards snap to the grid and line up with other cards, with guide lines while you move them. Turn this off with the magnet button.
- Save a whole board as a PNG or SVG picture, or copy it as a picture.
- Build a mind map with the keyboard. `Tab` adds a connected card and `Shift+Enter` adds one beside it with the same parent.
- The PDF reader shows the contents of a document and the current chapter, fits a whole page and opens protected PDFs. Copper never saves the password.
- Draw a box on a PDF page to keep a table or chart as a picture in the companion note, with a link to its page.
- After an update, a small card shows what is new. The same text is in Settings → About & Diagnostics.
- Choose an accent color for all themes in Settings → Appearance.
- [Work across notes](docs/linked-reading.md) with pinned previews, contextual backlinks, Vault search previews, reading positions and colored tab groups.
- Fold sections and follow numbered equation references in reading mode. Export selected notes in a folder to one HTML document or PDF with linked contents.
- Save local passage annotations, turn them into tasks and review optional Assistant suggestions across selected notes.
- Check affected links before a rename or move and undo the latest reviewed rename from its notice.
- Turn on an optional AI assistant in Settings → Assistant. Connect your ChatGPT plan, your Claude plan through your own Claude Code, an API key (Anthropic, OpenAI, OpenRouter, DeepSeek, Gemini, Mistral, Groq or xAI), Ollama, or any OpenAI-compatible server. Keys are encrypted with your system's secure storage. See [docs/assistant.md](docs/assistant.md) for what is sent and where.
- Summarize notes, PDFs and Journal entries with five templates and links to the pages or entries used, explain selected text, get tag, folder and issue suggestions to accept one by one, and summarize web links in a note.
- Schedule daily or weekly Journal recaps, written as notes with links to each entry. Each one covers everything since the recap before it. A recap that fails for a temporary reason is tried again.
- Links to Journal entries in a note open the entry in Journal.
- Draw on boards: **New board** creates a JSON Canvas (`.canvas`) file with text cards, sticky notes, shapes, cards for Vault notes, PDFs, images and web links, labelled arrows, groups that move their cards, and pen strokes. Double-click a file card, or press `Enter` on it, to open it beside the board. `Enter` also starts writing on a card, group or arrow. Links in a card open Vault files beside the board. Boards open in other JSON Canvas apps, and renaming a file in Copper updates the boards that show it. Unsaved board and sketch changes are kept as drafts, like notes.
- Sketch freely with **New sketch**, which opens an embedded Excalidraw editor saved as an `.excalidraw` file. Its fonts ship with Copper, so sketches work offline and make no network requests. Shapes you add to the sketch library are kept for every sketch.
- Add PDFs to a Library with **Add PDF to Library…**. Copper copies the PDF into `Library/Inbox` (editable in Settings → Files & Links) and creates a companion note beside it. PDFs in the Vault now show in the file tree and open in a reader with page navigation, zoom and find.
- Capture a thought from any app with **Quick capture**. Set its shortcut in Settings → Workspace, or bind `copper --capture` in your desktop's key settings. The text is saved as a Journal entry, and unsaved text is kept.
- Save an article from the web with **Clip web page…**. It becomes a note in the Library with its source, date and pictures, without menus and ads.
- Open links from the editor with `⌘`-click or `Ctrl`-click: Markdown links to Vault files, `[[wiki links]]`, PDF page links and web links. A plain click still places the cursor.
- PDFs now appear in the note list with the notes of their folder.
- Highlight text in a PDF, optionally with a comment. Highlights are saved in the companion note as quotes with a `file.pdf#page=N` link, which opens the reader at that page from reading mode. The reader's Highlights list jumps to each one and marks any whose text is no longer on its page. Renaming or moving the PDF, its note or their folder keeps these links working. Archiving the note keeps its highlights in the reader, and **Restore note** or a new highlight brings it back.
- Folders in the file tree show how many notes, PDFs, boards and sketches they hold, nested folders included, and the counts update as files change.
- Save a Vault search as a list with **Save as list**. Saved searches appear in the Notes sidebar with their current result count. Open one to see its matching notes, and pin, rename, reorder by dragging or delete it. Lists are remembered per Vault and never change your notes.
- Move whole Markdown blocks with `Alt+↑` and `Alt+↓`: a list item with its nested items, a heading with its section, or a paragraph, code block, table or quote. Numbered lists keep counting in order. In live preview, drag a block by the handle beside it.
- Links now follow a renamed or moved note, PDF, image or folder in every note, Journal entries and issues included. A message says how many notes changed and offers **Undo**.
- Type `[[` to pick a note, one of its other names (`aliases`) or a heading. Links such as `[[Note#Heading]]` open at the heading.
- Start notes from templates. Notes in the `Templates` folder show in the `/` menu and in **New note from template…**, with `{{title}}`, `{{date}}`, `{{time}}` and `{{date:FORMAT}}` filled in. Templates stay out of All Notes and of views that don't ask for them.
- Show notes as a table or a board. **New view…** or the switch on a saved search adds filters, columns, sorting and grouping by any property. Dragging a card changes that property in the note. In a list, only the first value changes.
- **Quiet writing** hides everything but your note, fades all but the current sentence or paragraph and keeps the cursor centered. `Esc` leaves it.
- **Rewrite with AI…** changes selected text by your instruction. The old and new text show side by side in the note, and nothing changes until you accept.
- Paste screenshots and copied images into a note. They are saved in your attachments folder.
- Text pasted from web pages and documents keeps its headings, lists, links, tables and code as Markdown. `Ctrl+Shift+V` or `⇧⌘V` pastes plain text.
- Format with the keyboard: headings, lists, tasks, quotes, code and strikethrough. Use a shortcut again to remove the format. Settings → Hotkeys lists them all.
- Resize an image in a note by dragging a corner or picking a size. The width is kept in the note as `![Map|400](map.png)`.
- Journal shows formatting, images and link suggestions while you write. Pasted images appear in the entry.
- Add a **Task board** from the `/` menu: columns of cards inside a note, saved as headings and a checklist. Cards moved to Done are checked. The board moves, folds and is reordered as one block. Cards say when a task has notes or subtasks below it.
- Keep Copper above other windows with the pin in the top bar.
- Give a note a large first letter from its three-dot menu.
- Right-click in a note for clipboard actions, formatting, a link to the current heading, AI actions and **Create issue from text**.
- The Properties panel suggests names and values you already use.
- Give folders an icon and color, see a note's folders above its title and jump between headings with the mini outline at the note's edge.
- Switch the Journal activity grid to a month calendar and choose a day to see its entries.
- Hide folders from the file tree, lists, search and link suggestions, from the folder's menu or in Settings → Files & Links.

- See the checkboxes of all your notes under **To-dos**: due today, upcoming, all or done. Give one a date or priority, move overdue ones to today, or turn one into an issue. Dates are kept in the note as `[due:: 2026-12-31]`.
- Read earlier versions of a note with **Version history…** in a Vault that uses Git. Compare what changed, restore a version and undo it.
- Rest the pointer on a link to preview the note behind it.
- Format text from a bar at the bottom of the note. It shows what applies at the cursor. Turn it off in the note's three-dot menu or in Settings → Editor.
- Tables and callouts are drawn while you write. Click a table cell to edit it.
- The Properties panel lists notes that mention the open note without a link. Link them one at a time or all at once.
- Type a date, priority and labels at the end of a new issue's title, such as `Call Sam tomorrow !! #work`.
- Quick capture can save a note or an issue as well as a Journal entry.
- Undo a status change of an issue.
- End a sum with `=` in a note to get its answer, then press `Tab` to add it. Sums can use names such as `Days = 3`, percentages, units, money and functions. Added answers change when their numbers do. Turn it off in Settings → Editor.
- Use `copper` in a terminal, a script or an AI agent to search and read notes and to add notes, issues, Journal entries and boards. Add the command in Settings → Workspace. See [docs/command-line.md](docs/command-line.md).
- Make a board from the nested list in a note with **New board from outline**, or let the assistant draw one with **Draw note as board with AI**.
- Add the text you copied to Quick capture with a button, or start with it.
- A code block without a language offers the one it looks like.

### Changed

- The estimate of an issue is saved in its file when you change it. It was only in Focus before.
- A search with several words shows only notes that hold all of them. Before, one word was enough.
- An identical picture that you paste again uses the file that is already in the folder.
- `⌘K` and `⌘P`, or `Ctrl+K` and `Ctrl+P`, open one list of commands and notes. It finds the text of notes, works with the arrow keys and can create a note.
- The note list shows each note's folder, first image and finished to-dos.
- The sidebar and the work have calmer surfaces without dividers. Issue status and priority have their own marks, and grouping and order moved into **Display**.
- Wiki links show the note's name while the cursor is on another line. Links to issues open the issue in Tasks.
- The search index rebuilds once on upgrade.
- The `/` menu matches Copper's other menus.
- Journal entries sit on a timeline: a rail with a dot per entry, pill-shaped day labels, timestamps in small monospace capitals and rounder cards. The rail follows every light and dark theme and turns solid when the system asks for more contrast.
- Invalid frontmatter now shows the line and reason in the editor and the Properties panel, and live preview keeps the broken block visible until it is fixed.

### Fixed

- A save keeps the permissions, line endings and byte order mark of a file.
- A file or folder can be renamed when only its letter case changes.
- When the system has no Trash for a drive, Copper offers a `.trash` folder in the Vault and never deletes the file.
- Text files in another encoding open for reading and can be converted to UTF-8.
- Formulas in exported files no longer have their source beside them in other apps.
- Wiki links with escaped aliases in Markdown tables open and preview the intended note or section.
- Wiki links to notes that differ only by case keep separate backlinks. Renaming one leaves references to the other intact.
- Wiki links, backlinks and rename previews prefer an exact Vault path over a nested match. Find in reading mode reveals matching text inside folded sections.
- HTML and PDF exports preserve heading links when wiki aliases or folder paths display the same name as another section.
- Reading mode prefers the full search phrase in table cells and reveals folded equations when a search matches their labels.
- Mixed search queries skip standalone punctuation when matching terms. Long wiki links retain their full selection even when previews are truncated.
- Vault search jumps to word prefixes and finds accented spellings. The outline counts repeated links on one line separately and opens the selected citation.
- Folder moves preserve annotations and report conflicts. A failed search refresh after rename, trash or undo leaves tabs and pins in sync with the files.
- HTML and PDF exports follow local links by heading name, including names with spaces. Headings named FN1 or FNREF1 no longer interfere with footnote links or outline navigation.
- Copy link to this heading keeps the selected occurrence in the editor. Local Markdown links in reading mode reveal folded destinations by heading name.
- Heading links now follow the first matching visible name, including linked text. Display equations followed by dividers no longer appear as headings or displace backlink sections.
- Reader search finds table headers, ignores Copy buttons and leaves the Vault search shortcut available. Copied heading links now handle inline math consistently. Assistant review skips passages changed or removed while waiting.
- Pinned previews follow note and folder moves, including undo, and close when their destination goes to Trash. Backlink counts refresh after edits in another pane.
- Copied section links now handle emoji shortcodes. Backlinks show the correct source section after quoted and underlined headings. Copper rebuilds the local index once to refresh existing links.
- Linked previews now find sections deep in long notes. The editor counts quoted and underlined headings when following links to repeated section names.
- Task board columns no longer take over links to sections with the same name. Pinned previews now start at the linked occurrence of a repeated heading.
- Backlinks and renames ignore code examples inside Markdown tables. Copied heading links now reach the same section in the editor and reader when a heading uses a reference-style link.
- Rename review and backlinks distinguish escaped backticks from code and skip indented examples. Formatted headings share numbering with plain headings. Annotation review identifies unreadable notes and keeps the rest available.
- Copied links to repeated headings now reach the same section in editing and reading modes. A stray backtick in another paragraph no longer hides links from backlinks or rename review.
- Backlinks and heading counts ignore wiki links inside code and show resolved links only on the intended note when filenames match.
- Copied heading links open the intended section in reading mode. Double-clicking a search result pins it with one history entry. Open to review switches the destination pane to editing and shows the suggestion.
- Section moves preserve passage annotations. Back restores the focused split pane, search highlights stay aligned after Unicode text, and heading counts and citation excerpts follow the same links as the editor.
- Back returns to the previous position after a search within a note. Backlinks reveal the cited block even when a section is folded or a link has a label.
- Tab groups stay together when reordered. Unrelated file changes preserve passage marks, and moving notes to Trash clears their annotations and pending suggestions.
- Rename reviews warn when Copper cannot check a board or PDF companion note.
- Dates of notes, issues and projects can be typed. Half-typed dates were saved, and removed the date that was there.
- Visiting the Date property no longer rewrites it. A date with a time, or in words, was shortened or erased.
- A property is always saved in the note where it was changed, also when another note opens at that moment.
- The text cursor is visible in dark themes.
- Notes show the signs in `2 * 3` and `snake_case`. They were hidden as if they marked bold or italic text.
- Copper quits normally after Quick capture was opened. An error message kept it from closing.
- Link addresses and code in the editor use the theme's colors. They were nearly invisible in dark themes.
- A heading directly below a note's properties shows at its full size.
- In a small window, the note keeps enough room for its text and its top bar buttons.
- Web addresses in notes show their underscores.
- A rename rebuilds a damaged search index first, so links still follow, and says when it couldn't check them.
- Hidden folders stay hidden when a folder above them is renamed. Templates, the Library and Journal recaps follow their renamed folder.
- **New note from template…** starts in the name field when you open it from the **+** menu.
- Checkboxes in notes have names for screen readers.
- Reading mode no longer shows a note's properties as a heading.
- `Ctrl+B` in a note no longer hides the left sidebar as well, and `Ctrl+K` no longer adds a link and opens the command palette at once. `Ctrl+K` links selected text, and opens the palette when nothing is selected.
- `Ctrl+/` in a note no longer adds a comment while it switches Live Preview.
- Links to files dropped into a note in a folder now open, and names with spaces or brackets work.
- Count links with their own text, such as `[[Note|label]]`, as backlinks.
- Offer to reload or keep your version when a note, Journal entry or drawing changed on disk. The desktop app lost the reason for the failed save and showed only a message.

## 0.4.0 — 2026-12-21

### Added

- Use Focus to run Pomodoro sessions, a stopwatch or a countdown. Start from a note or issue to link the session automatically.
- Plan time blocks, compare tracked time with task estimates, review weekly totals and optionally include a daily summary in Journal.
- Enable the global timer shortcut separately for each Vault on each device. Focus history lives in `.copper/focus.json`.

## 0.3.0 — 2026-12-20

### Added

- Capture dated Markdown entries in Journal. Organize them with nested tags, search, pins and archives, tick checklists, and track activity and streaks. Turn an entry into a note or a Tasks issue.
- Open standalone Markdown files in tabs without creating a Vault. The viewer supports explicit saves and detects changes on disk.
- Use reading mode in Notes and the viewer for an outline, typography controls, diagrams, math, document statistics, printing and export.
- Customize editor typography and add an optional message when committing Vault changes.
- Export a note as PDF or HTML from its file actions menu or the command palette. Exports include unsaved edits, embed Vault images and leave out properties. PDFs render in an isolated window that runs no scripts.
- Split the Notes editor into up to four panes side by side. Use **Open to the side** (`⌘\` or `Ctrl+\`) to move a note into a new pane, drag tabs between panes or onto an editor's edge, cycle panes with `⇧⌘\` or `Ctrl+Shift+\`, and use **Close pane** or **Close split** to merge tabs back. Each Vault remembers its panes and their widths.

### Changed

- Reading mode's **Save PDF** and **Save HTML** now save the same standalone document as the note export, named after the note, instead of printing the whole window as `Document.pdf`.
- Copper moves recognized legacy task files into `.copper/tasks/` on Vault open. Use **Edit source** in Tasks to edit the Markdown. Other notes stay in place.
- Journal stores entries in `.copper/journal/`. The search index rebuilds once on upgrade.
- Saving a note or Journal entry in a large Vault is faster because Copper avoids rechecking every link against every file.

### Fixed

- Show images that a note in a folder refers to by a path from its own folder, such as `![](icon.png)`, in the live editor. The editor, reading mode and export now all look in the note's folder first and then in the Vault root.
- Recover note drafts after external moves and guard against overwriting newer changes on disk.
- Improve board ordering and cross-column dragging, correct project counts, and protect unsaved edits when restoring archived tasks.
- Preserve task links during migration and improve search after files move or change names.
- Update Electron and other dependencies to address security advisories.

### Development

- Add pinned mise tasks and repository-local OpenSpec tooling, baseline specifications and a source inventory.

## 0.2.2 — 2026-10-18

- Support Apple Silicon only for macOS releases; remove Intel builds and download guidance.
- Retain Windows x64 and Linux x64/ARM64 installers.

## 0.2.1 — 2026-10-18

Adds bounded, credential-free diagnostics for macOS signature and notarization verification.
The unpublished 0.2.0 tag is retained after its Intel verification failure.

## 0.2.0 — 2026-10-18

- Developer ID signed and Apple-notarized macOS installers, with verified update metadata.
- Separate Copper Dev identity, icon, and app data for everyday development.
- macOS update downloads and explicit restart, with progress and retry handling.
- Protected, repeatable release builds and complete installer checksums.
- Electron and transitive dependency security fixes since 0.1.0.

## 0.1.0 — 2026-09-27

First release from `antick/copper`. Version numbering starts fresh here; this
Electron app replaces the legacy Tauri app and its separate release feed.

### Notes

- Write Markdown with live preview, linked notes, backlinks, search, tags, and properties.
- Keep notes in a local folder, with favorites, tabs, archive/restore, and supported text, code, and image previews.
- Review and push changes from an existing Git vault after granting permission.

### Tasks

- Organize issues into projects, searchable lists, and kanban boards.
- Set statuses, priorities, labels, and due dates, and customize project workflows.
- Use project overviews, persistent task tabs, pinned projects, resizable issue columns, and keyboard-accessible board movement.
- Store projects and issues as Markdown files alongside your notes.

### Desktop and website

- Run on Electron with Copper branding, light and dark palettes, and shared Notes/Tasks navigation.
- Keep files local without an account, with guarded file access and opt-in Git and remote images.
- Add the landing page with Notes and Tasks screenshots.
- Organize the desktop app and Astro landing page in a pnpm/Turborepo workspace.

### Release status

- Include macOS Apple Silicon/Intel DMG and ZIP, Windows x64 EXE, and Linux x64/ARM64 AppImage and DEB installers.
- macOS uses ad-hoc signing; Windows has no publisher certificate. Installation warnings are documented, and updates are manual.
- Saved task views, dependencies, milestones, and note-checkbox ingestion are not included.
- Legacy installations use a different update feed and need a fresh installation from this repository. Back up your vault before migrating.

## Legacy history

The previous repository recorded a Tauri 0.1.0 release on 2026-08-18. Its
version numbers and installers do not belong to this repository’s release series.
The development version 0.2.0 was reset to 0.1.0 for this first release.

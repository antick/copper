# Notes workspace

## Purpose

The Notes workspace is the default vault mode for browsing folders, opening note tabs, editing Markdown, and viewing properties and backlinks in a shared shell layout with resizable panes.

## Requirements

### Requirement: Notes mode in app shell

The system SHALL host Notes inside the vault app shell with left file tree, optional note list, central editor, and optional properties pane driven by per-vault session state.

#### Scenario: Enter notes workspace

- **WHEN** the user opens a vault and the session workspace mode is Notes
- **THEN** the shell renders the notes layout with tabs, sidebars, and editor pane

### Requirement: Tab session

The system SHALL persist open note tabs, the active tab path, sidebar collapse flags, favorites,
and the split editor's panes, their tabs and active paths, the focused pane's position and each
pane's width share per vault in session storage separate from note file content.

#### Scenario: Restore tabs on return

- **WHEN** the renderer loads session for a vault id via `load_session`
- **THEN** the tab strip and pane collapse state match the saved session object

#### Scenario: Restore a split

- **WHEN** a saved session contains a split with tabs that still exist in the Vault
- **THEN** every pane is restored with its tabs, active note, focused position and width, and
  panes left without tabs are dropped, with a single remaining pane restored without a split

#### Scenario: Pane widths survive a restart

- **WHEN** the user resizes the split panes and restarts Copper
- **THEN** the panes come back with the same shares of the editor width

#### Scenario: Older sessions

- **WHEN** a session saved before split editors existed is loaded
- **THEN** it restores as a single pane with no error

### Requirement: File tree mutations

The system SHALL create, rename, move, archive, restore, and trash note paths through validated IPC so tree changes stay consistent with on-disk Markdown files.

#### Scenario: Rename note from tree

- **WHEN** the user renames a note in the file tree and the renderer invokes `rename_path`
- **THEN** the main process updates the file on disk and the tree reflects the new path

### Requirement: Welcome entry

The system SHALL route the application root to a welcome surface where the user picks or reopens a vault before entering a vault route.

#### Scenario: Initial navigation

- **WHEN** the user loads the app without an active vault route
- **THEN** the router sends them to the welcome route that offers vault selection

### Requirement: Note export

The system SHALL let the user export the active Markdown note as a standalone PDF or HTML
document from the note's file actions menu and the command palette, without entering reading
mode and without changing the note file, and SHALL save reading mode's PDF and HTML exports
the same way.

#### Scenario: Export a note as PDF

- **WHEN** the user chooses Export as PDF for an open note and confirms the save dialog
- **THEN** Copper writes a PDF named after the note by default that contains the note title and
  rendered content, and reports that the export was saved

#### Scenario: Export a note as HTML

- **WHEN** the user chooses Export as HTML for a note that shows a Vault image
- **THEN** the saved HTML file contains the rendered note with the image embedded, opens
  without Copper or network access to the Vault, and contains no scripts

#### Scenario: Unsaved edits are exported

- **WHEN** the note has edits that are not saved yet
- **THEN** Copper flushes them before exporting, and exports the recovery draft if the save
  fails, so the export matches what the editor shows

#### Scenario: Properties are not exported

- **WHEN** the note starts with YAML front matter
- **THEN** the exported document omits the front matter

#### Scenario: Cancel or fail

- **WHEN** the user cancels the save dialog, or writing the file fails
- **THEN** the note is unchanged, no partial file is reported as saved, and Copper shows that
  the export was canceled or failed

#### Scenario: Isolated PDF rendering

- **WHEN** Copper renders a PDF
- **THEN** the content is rendered in a hidden window that runs no scripts, cannot navigate or
  open windows, and can load only the export document and embedded or `https:` images

#### Scenario: Save from reading mode

- **WHEN** the user chooses Save PDF or Save HTML from reading mode's Share menu, in a Vault or
  in the standalone Markdown viewer
- **THEN** Copper saves the same standalone document as the note export, named after the note,
  instead of printing the window

### Requirement: Split editor

The system SHALL let the user show up to four Notes editor panes side by side, each with its own
tab strip and active note, with exactly one focused pane that receives open-note actions.

#### Scenario: Open to the side

- **WHEN** the user chooses Open to the side for the active note in a pane with other tabs and
  fewer than four panes are open
- **THEN** a new pane opens on the right of that pane with the note active and focused, and the
  original pane keeps its other tabs

#### Scenario: Open to the side with four panes

- **WHEN** four panes are open, or the note is its pane's only tab, and the user chooses Open to
  the side
- **THEN** the note moves to the neighbouring pane and that pane is focused

#### Scenario: Focus follows interaction

- **WHEN** the user clicks or moves keyboard focus into an unfocused pane, or chooses Focus next
  editor pane
- **THEN** that pane becomes focused, and properties, backlinks, file actions and tab commands
  apply to its active note without reloading any editor

#### Scenario: A note is open in one pane only

- **WHEN** the user opens a note that is already open in another pane
- **THEN** Copper focuses that pane and its tab instead of opening a second editor for the note

#### Scenario: Drag a tab to another pane

- **WHEN** the user drags a tab onto another pane's tab strip or editor
- **THEN** the note moves into that pane at the drop position and that pane is focused, and a
  pane left without tabs closes

#### Scenario: Drag a tab to an editor edge

- **WHEN** fewer than four panes are open and the user drops a tab on the left or right edge of
  an editor
- **THEN** a new pane with that note opens on that side of the editor

#### Scenario: Resize panes

- **WHEN** the user drags the divider between two panes, or focuses it and presses the arrow,
  Home or End keys
- **THEN** the two panes beside it change width and neither becomes narrower than the minimum

#### Scenario: Close a pane

- **WHEN** the user chooses Close pane
- **THEN** that pane closes and its tabs move to the pane beside it

#### Scenario: Close the split

- **WHEN** the user chooses Close split, or closes the last tab in the only other pane
- **THEN** the remaining tabs are kept in a single pane and no tab is lost

#### Scenario: Unsaved edits survive focus changes

- **WHEN** the user types in one pane and focuses another before the save completes
- **THEN** the edit is saved normally and no stale-write conflict is reported

#### Scenario: Narrow editor area

- **WHEN** the editor area is too narrow for the panes side by side
- **THEN** the panes stack vertically and all remain visible

#### Scenario: File operations update both panes

- **WHEN** a note open in the unfocused pane is renamed, archived, moved or deleted
- **THEN** that pane's tab follows the new path or is removed

#### Scenario: File operations update every pane

- **WHEN** a note open in an unfocused pane is renamed, archived, moved or deleted
- **THEN** that pane's tab follows the new path or is removed

### Requirement: Folder counts

The system SHALL show the number of notes in each file-tree folder, including nested folders, and
SHALL update the count when files are added, moved or removed.

#### Scenario: Add a note

- **WHEN** the user creates a note in a folder
- **THEN** that folder's count and each ancestor's count increase by one

### Requirement: Saved searches

The system SHALL let the user save a Vault search query as a named list in the sidebar that shows
its matching notes and count, ordered and pinned per Vault in session state. Pinned lists SHALL
also appear in the Pinned section. With the note list shown, opening a list SHALL show its results
in the note list; otherwise it SHALL open Vault search with the saved query.

#### Scenario: Save a search

- **WHEN** the user runs a Vault search and chooses Save as list
- **THEN** a list with that name appears in the sidebar and opening it shows current results

#### Scenario: Pin and reorder

- **WHEN** the user pins a saved search or drags it to a new place
- **THEN** the list appears in Pinned or keeps its new order after the Vault is reopened

#### Scenario: Folder counts include files

- **WHEN** a folder holds a note, a PDF and a board
- **THEN** its count is 3 and images or code files are not counted

#### Scenario: Very many results

- **WHEN** a saved query has more matches than a search returns
- **THEN** its count shows the limit with a plus sign

#### Scenario: Results change

- **WHEN** a note starts matching the saved query
- **THEN** it appears in the list after indexing without the user editing the list

#### Scenario: Delete a list

- **WHEN** the user deletes a saved search
- **THEN** only the list is removed and no notes change

### Requirement: PDFs in the note list

The system SHALL list PDF files with the notes of the selected folder in the note list, titled by
file name, sorted with notes and opening in the PDF reader.

#### Scenario: Folder with a PDF

- **WHEN** the user selects a folder that contains `paper.pdf` and `paper.md`
- **THEN** the note list shows both rows, `paper.pdf` and `paper`, and the PDF row has no Archive
  action

### Requirement: Table and board views

The system SHALL show a saved search as a list, a table or a board. A view SHALL support filters on
properties, tags, folder and modified day that all have to match, sorting by a table column, chosen
columns and board columns by one property. A view can cover every note without a search. Views SHALL
be stored in the Vault session and never in Markdown.

#### Scenario: Move a card

- **WHEN** the user drags a card from `draft` to `active`, or chooses it in the card's Move menu
- **THEN** only the `status` property of that note changes

#### Scenario: Property called name

- **WHEN** notes have a `name` property and the user shows, filters, sorts or groups by it
- **THEN** the view uses that property, and the note's title stays in a Title column of its own

#### Scenario: Open a note from a view

- **WHEN** the user opens a note from a table
- **THEN** the editor shows it and one click brings the view back

#### Scenario: New note in a view

- **WHEN** the user creates a note in a view filtered to a folder and a status
- **THEN** the note is created in that folder with that status

#### Scenario: Card with a list, number or checkbox

- **WHEN** a card moves on a board grouped by a property that holds one of these
- **THEN** only the first value of a list changes, and a number or checkbox keeps its type

### Requirement: Folder looks and path

The system SHALL let the user give a folder an icon and color, stored in the Vault session, and SHALL
show a note's folders above its title. In the note-list layout a folder there opens its notes.

#### Scenario: Rename a styled folder

- **WHEN** a folder with an icon is renamed in Copper
- **THEN** it keeps its icon and color

### Requirement: Hidden folders

The system SHALL leave folders the user hides out of the file tree, note lists, search and link
suggestions without moving or changing files. Links to notes in them SHALL still open.

#### Scenario: Show again

- **WHEN** the user removes a folder from the hidden folders in Settings
- **THEN** its notes are listed and found again

#### Scenario: Folder above is renamed

- **WHEN** a folder that contains a hidden folder is renamed in Copper
- **THEN** the hidden folder stays hidden under its new path

#### Scenario: Other places that list folders and files

- **WHEN** the assistant suggests a folder, or the user adds a file to a board
- **THEN** hidden folders are not offered, and their names are not sent to the provider

### Requirement: To-dos view

The system SHALL show the checkboxes of all notes in Notes, as Today with overdue ones first,
Upcoming by day, All by note and Done. To-dos SHALL NOT appear on issue boards.

#### Scenario: Check a to-do

- **WHEN** the user checks a to-do
- **THEN** only that line of the note changes, and Undo is offered

#### Scenario: The line moved

- **WHEN** lines were added above the to-do since the list was read
- **THEN** the nearest line with the same text changes

#### Scenario: The line is gone

- **WHEN** no line has that text any more
- **THEN** nothing is written, the reason is shown and the list is read again

#### Scenario: Move some to-dos to today

- **WHEN** the user moves overdue to-dos to today and some of them can't be changed
- **THEN** the others are moved, the message says how many of each, and Undo is offered for the moved ones

#### Scenario: Type a due date

- **WHEN** the user types a due date with the keyboard
- **THEN** it is saved once, after Enter or when the focus leaves, and a half-typed date changes nothing

#### Scenario: Turn into an issue

- **WHEN** the user turns a to-do into an issue
- **THEN** the issue takes its text, date, priority and tags, and the line becomes a link to the issue

#### Scenario: Open in note

- **WHEN** the user opens a to-do
- **THEN** its note opens at that line

### Requirement: Details in the note list

The system SHALL show the folder, change time, tags, first image and to-do progress of notes in the
note list, and the words of the note without Markdown marks.

#### Scenario: Title said twice

- **WHEN** a note starts with a heading that says its file name
- **THEN** the file name above the note is small, and can still be used to rename it

### Requirement: Linked reading
Notes SHALL support pinnable movable previews with side opening, contextual backlinks, search previews and match navigation, position history, section folding and equation references.

#### Scenario: Follow a reference
- **WHEN** a reader opens a matching passage and goes back
- **THEN** the previous reading position is restored

#### Scenario: Inspect a link
- **WHEN** the reader pins a preview
- **THEN** the reference remains available while working

### Requirement: Organize and share notes
Notes SHALL provide named collapsible colored tab groups, combined PDF and HTML export and link impact review with rename undo.

#### Scenario: Export a selection
- **WHEN** several notes are selected for export
- **THEN** the combined document includes the selected notes without modifying the originals

#### Scenario: Review a rename
- **WHEN** a rename affecting links is cancelled
- **THEN** files remain unchanged

### Requirement: Passage review
Notes SHALL retain local annotations across reloads, allow task creation and offer explicit batch AI review with per-change decisions.

#### Scenario: Review stale text
- **WHEN** a marked passage changed before applying a suggestion
- **THEN** Copper avoids overwriting the changed text and reports the problem

### Requirement: Linked reading continuity
Notes SHALL preserve unchanged marks during refresh, detach annotations after trash, disclose incomplete link inspection, follow rendered citations, restore same-note jumps and keep grouped tabs together.

#### Scenario: Review file changes
- **WHEN** a board or PDF companion cannot be checked
- **THEN** the rename review warns about incomplete inspection

#### Scenario: Return from search
- **WHEN** a reader jumps within the current note and chooses Back
- **THEN** the prior reading position returns

#### Scenario: Refresh or replace
- **WHEN** a note refreshes with unrelated edits
- **THEN** unchanged passages remain marked and changed passages stay protected

#### Scenario: Reuse a trashed path
- **WHEN** a new note replaces a trashed one
- **THEN** the new note has no inherited marks or suggestions

#### Scenario: Follow a citation
- **WHEN** a backlink points into a folded section
- **THEN** the reader reveals the referenced block

#### Scenario: Move tabs
- **WHEN** a tab is reordered across a group boundary
- **THEN** the group retains one header

### Requirement: Preserve reading targets
Copper SHALL keep annotations on moved and stationary passages, remember focused panes, and resolve search and link targets against original text.

#### Scenario: Organize a note
- **WHEN** sections containing identical quotes move
- **THEN** each mark and pending suggestion stays with its original passage

#### Scenario: Follow a reference from a split
- **WHEN** a user focuses a pane or opens a side preview and navigates onward
- **THEN** Back restores that pane's note and position

#### Scenario: Locate matches
- **WHEN** a search follows Unicode text or a citation follows an earlier mention
- **THEN** the original match is selected and the excerpt surrounds the citation

#### Scenario: Match headings
- **WHEN** formatting or hyphens differ in a valid heading link
- **THEN** the outline counts the reference at the heading navigation resolves

### Requirement: Direct navigation in Notes
Notes SHALL resolve copied reader anchors, record one jump per search double-click and open suggestions for editing in the target pane.

#### Scenario: Follow a copied anchor
- **WHEN** a reader follows a heading link
- **THEN** the generated id takes precedence over exact and normalized heading names

#### Scenario: Pin a search result
- **WHEN** a user double-clicks a search match
- **THEN** the tab is pinned and one Back returns to the prior location

#### Scenario: Open a suggestion across panes
- **WHEN** Open to review targets a pane in reading mode
- **THEN** it switches to editing and shows the suggestion for acceptance

### Requirement: Partial annotation recovery
Copper SHALL isolate unreadable records while listing other notes for review.

#### Scenario: Damaged annotation
- **WHEN** one other note has invalid saved annotations
- **THEN** Copper names the unreadable note and keeps valid notes available for explicit selection

### Requirement: Consistent preview targets
Copper SHALL exclude board columns from section ID numbering and resolve pinned excerpts using reader heading IDs before text matches.

#### Scenario: A section shares a board column name
- **WHEN** a task board column and a later section both say Done
- **THEN** the done anchor targets the real section in the reader and editor

#### Scenario: Pin the second section
- **WHEN** a preview targets the generated ID of a repeated heading
- **THEN** pinning preserves the excerpt starting at that occurrence and opening to the side targets the same section

### Requirement: Markdown section lookup across the full note
Copper SHALL count quoted and Setext headings when resolving duplicate section IDs and locate a requested section before limiting the preview excerpt.

#### Scenario: Duplicate after another heading style
- **WHEN** a quoted or underlined Budget heading precedes a Budget section
- **THEN** budget-1 selects the later section in the editor and reader

#### Scenario: Late section preview
- **WHEN** budget-1 occurs beyond the first 9600 characters
- **THEN** its preview shows the later section and retains the note title

### Requirement: Keep linked views current
Copper SHALL keep pin destinations and open backlink views synchronized with workspace file changes.

#### Scenario: Rename, move and undo with a pinned section
- **WHEN** a pinned note or its parent folder moves or the move is undone
- **THEN** the pin keeps its excerpt and opens the original heading at its current path

#### Scenario: Trash a pinned destination
- **WHEN** a note or parent folder goes to Trash
- **THEN** pins for that destination close

#### Scenario: Edit a reference beside its target
- **WHEN** a link is added or removed in another pane and indexing completes
- **THEN** the open destination updates its heading counts and backlinks without reopening

### Requirement: Resolve passages against current content
Copper SHALL use Markdown source matches for reader navigation, share heading IDs before math rendering and validate each queued passage immediately before sending it.

#### Scenario: Search a rendered note
- **WHEN** a Vault search matches a table header or a word also shown by a reader control
- **THEN** the reader reveals the source match and ignores the control

#### Scenario: Inline math in a heading
- **WHEN** a heading with inline math precedes an equivalent plain heading
- **THEN** copied IDs identify the same occurrences in the editor, reader and linked previews

#### Scenario: A queued passage changes
- **WHEN** another passage changes or its annotation is removed while a previous request runs
- **THEN** the remaining request for that passage is skipped and Copper reports the skip

### Requirement: Heading link round trips
Copper SHALL copy the selected section ID in the editor and follow local reader links by exact ID before visible name.

#### Scenario: Copy the second matching heading
- **WHEN** a user copies a link to the second Budget heading after a linked Budget heading
- **THEN** the link retains the target note and resolves to budget-1

#### Scenario: Click a visible name inside a note
- **WHEN** a local Markdown link names a heading inside a folded parent
- **THEN** the reader reveals and scrolls to that heading while preserving exact equation and footnote anchors

### Requirement: Stable local anchors in exports
Copper SHALL preserve local heading, footnote and equation navigation in the reader and exported notes.

#### Scenario: Export a visible heading link
- **WHEN** a collection contains links by visible name or encoded spaces
- **THEN** each link targets the matching heading in its own article

#### Scenario: Heading and footnote share a name
- **WHEN** headings have IDs fn1 and fnref1 and a footnote is referenced twice
- **THEN** the outline selects the headings and both citations and their return links use distinct correct targets

### Requirement: Recover after workspace moves
Copper SHALL reconcile completed filesystem changes independently of search indexing and preserve local annotations during path conflicts.

#### Scenario: Destination already has local annotations
- **WHEN** a folder moves to a path with old annotation records
- **THEN** unrelated annotations follow their notes, displaced records remain separate and the rename notice reports the conflict

#### Scenario: Search fails after rename, trash or undo
- **WHEN** the filesystem operation succeeds and the following scan fails
- **THEN** tabs and pins follow the completed operation and Copper warns about search without reporting the file operation as failed

### Requirement: Locate indexed words
Copper SHALL use word prefixes and preserve original characters in Vault search previews and jumps.

#### Scenario: A suffix precedes the matching word
- **WHEN** searching for choke in a note containing artichoke before Choke
- **THEN** the preview, editor and reader locate Choke

#### Scenario: Accent differences
- **WHEN** searching for cafe in a note containing Café
- **THEN** Copper locates the original accented text

### Requirement: Ignore punctuation in fallback terms
Copper SHALL use the indexed search terms when falling back from a phrase.

#### Scenario: A list before a matching term
- **WHEN** the query is missing - budget and only Budget and a list marker occur
- **THEN** the preview, editor and reader locate Budget

### Requirement: Reader search destinations
Reading mode SHALL reveal the matched table cell or display equation when opening a Vault search result.

#### Scenario: Competing table cells
- **WHEN** Budget precedes Budget plan in the same row and the query is budget plan
- **THEN** Copper reveals Budget plan before considering partial matches

#### Scenario: Hidden equation label
- **WHEN** a search matches the label of a display equation in a folded section
- **THEN** Copper expands the section and scrolls to that equation

### Requirement: Preserve wiki heading destinations
Copper SHALL preserve the reader's local heading targets when exporting wiki links as display text.

#### Scenario: Aliases and folder paths share display names with other headings
- **WHEN** a note containing wiki headings followed by plain headings with the same displayed names is exported
- **THEN** HTML and PDF links target the original occurrences within their own article and headings show short names

### Requirement: Labelled wiki links in table source
Copper SHALL exclude the escaped alias separator from wiki destinations in Markdown table source.

#### Scenario: Preview a note or repeated heading
- **WHEN** a table contains `[[Plan\|costs]]` or `[[Plan#budget-1\|costs]]`
- **THEN** clicking, pinning and opening to the side target Plan or its second Budget heading respectively

### Requirement: Recent tab switcher

Holding Ctrl and pressing Tab SHALL show the open tabs, most recently used first. Releasing Ctrl SHALL open the chosen tab and Escape SHALL cancel. Notes passed over SHALL NOT be loaded.

#### Scenario: Back and forth

- **WHEN** the user presses Ctrl+Tab once and releases
- **THEN** the previously used tab opens

### Requirement: Tabs with the same name

Tabs with the same file name SHALL show the shortest folder path that tells them apart.

#### Scenario: Two README files

- **WHEN** `api/README.md` and `web/README.md` are open
- **THEN** the tabs also show `api` and `web`

### Requirement: Close and reopen tabs

Notes SHALL close a tab with the middle button, close the other tabs or the tabs to the right, and reopen the last closed tabs in order. A tab with unsaved text SHALL be saved first.

#### Scenario: Reopen

- **WHEN** the user closes a tab and chooses Reopen closed tab
- **THEN** the note opens again at its place among the tabs

#### Scenario: Note was deleted

- **WHEN** the closed note no longer exists
- **THEN** the next closed note is opened

### Requirement: Choose where quick open puts a note

Quick open SHALL open the chosen note, open it in a new kept tab with Ctrl or Command and Enter, or to the side with Alt and Enter, and SHALL show these keys.

#### Scenario: To the side

- **WHEN** the user presses Alt+Enter on a note
- **THEN** the note opens in the pane beside the current one

### Requirement: Unused images

Copper SHALL list images that no note, board, sketch, Journal entry or issue uses, with their size, and SHALL move chosen ones to the system Trash after confirmation.

#### Scenario: Used on a board

- **WHEN** an image is only on a board
- **THEN** it is not listed

#### Scenario: Name written in another way

- **WHEN** a note names an image with escaped signs, HTML entities or another form of the same accented letter
- **THEN** it is not listed

#### Scenario: Used after the list was made

- **WHEN** a note starts using a listed image before the user confirms
- **THEN** that image is kept and the user is told

### Requirement: Live lists in notes

A `query` code block SHALL show the notes that match its search and SHALL stay current as notes change. A saved list SHALL be savable as a note that holds such a block. Exports SHALL hold the results as plain content.

#### Scenario: List of open work

- **WHEN** a note holds a `query` block with `tag:work has:todo`
- **THEN** the note shows the matching notes and updates after another note gains that tag

#### Scenario: Export of to-dos

- **WHEN** the user exports a note with a list of to-dos
- **THEN** the export holds the same to-dos in the same order as the list on screen

#### Scenario: Saved list as a note

- **WHEN** the user picks "Save as note" on a saved list
- **THEN** a note with the same live list opens

### Requirement: Random note

The system SHALL offer a command that opens a random note.

#### Scenario: Open one

- **WHEN** the user runs "Open random note"
- **THEN** a note other than the open one opens, when the Vault has more than one

### Requirement: Questions in templates

A template SHALL be able to ask questions, with free text or a choice, and SHALL keep or leave out parts by the answers. Copper SHALL ask each question once and SHALL create nothing when the user cancels.

#### Scenario: Choice

- **WHEN** a template holds `{{ask:Status|draft,done}}` and `{{if Status = done}}`
- **THEN** Copper offers both values and keeps that part only for `done`

#### Scenario: First answer is not a choice

- **WHEN** a template holds `{{ask:Mood=great|good,bad}}` and the user keeps the answer that shows
- **THEN** Copper writes `good`, the first choice

### Requirement: Daily notes

The user SHALL be able to open the note of today with one command and go to the daily note before or after it. The folder, the name with parts of the date, and the template SHALL be settings. Copper SHALL make a daily note only when it does not exist.

#### Scenario: First time today

- **WHEN** the user opens the note of today and it does not exist
- **THEN** Copper makes it from the template and opens it

#### Scenario: Second time today

- **WHEN** the user opens the note of today again
- **THEN** the same note opens and its text stays

### Requirement: Private mode

The user SHALL be able to blur the text of notes with one shortcut. Only the sentence with the cursor or the selected text SHALL stay readable, and a name in a list while the pointer is on it. The mode SHALL NOT change a file.

#### Scenario: Turn on

- **WHEN** the user turns on private mode
- **THEN** all text but the current sentence, or its list item, heading or table cell, is blurred until the user turns it off

#### Scenario: Text outside the editor

- **WHEN** private mode is on and the user looks at search results, cuts or notes on one page
- **THEN** their text is blurred too, and shows while the pointer is on it

#### Scenario: Several windows

- **WHEN** the user turns private mode on or off in one window
- **THEN** it changes in every window with notes

### Requirement: Daily word goal

The user SHALL be able to set a number of words for each day. The status bar SHALL then show the words added today and the number of days in a row with the goal reached. The count SHALL stay on this computer.

#### Scenario: No goal

- **WHEN** the goal is 0
- **THEN** the status bar shows no goal

### Requirement: Getting started note

The user SHALL be able to open a short tour as an ordinary note with to-dos. Copper SHALL offer it once in an empty Vault and SHALL NOT create it without being asked.

#### Scenario: Empty Vault

- **WHEN** the user opens a Vault without notes for the first time
- **THEN** a message offers the tour and no file is made yet

### Requirement: Recordings

The user SHALL be able to record sound in a note, pause it, and put it in the note as an attachment. The sound SHALL be written to the file while the recording runs, so that its length has no limit in memory. A recording SHALL go on while the user works in other notes, and SHALL end and be saved when the Vault closes. Copper SHALL save a running recording and its link before a window closes or the app quits. Only the main window SHALL get the microphone, and no window SHALL get a camera.

#### Scenario: Stop

- **WHEN** the user stops a recording
- **THEN** the sound is in the attachments folder and plays in the note

#### Scenario: Other note

- **WHEN** the user opens or edits another note while a recording runs
- **THEN** the recording goes on, and its link goes into the note where it started

#### Scenario: Note gets another name

- **WHEN** the note of a recording or a folder around it is renamed or moved while the recording runs
- **THEN** the link goes into that note at its new place

#### Scenario: Disk is full for a while

- **WHEN** a part of the sound can't be written
- **THEN** Copper says so, keeps that part and tries again

### Requirement: Fact cards

A `card` block SHALL show the properties of its note, or of a note it names, as a small card with a picture, in the editor, in reading mode and in exports. The block SHALL be able to choose the properties to show.

#### Scenario: Card of another note

- **WHEN** a block names another note
- **THEN** the card shows the properties of that note and opens it with a click

### Requirement: Page that was clipped before

Before a page is clipped, Copper SHALL say when a note from the same address is in the Vault and SHALL offer to open it. The user SHALL still be able to clip the page again.

#### Scenario: Same page with another ending

- **WHEN** the address differs only in words that count visits
- **THEN** Copper knows the page again

### Requirement: Week page

Copper SHALL show the daily notes of a week on one page where each day can be edited. A day without a note SHALL get one only when the user writes.

#### Scenario: Look at an empty week

- **WHEN** the user opens next week and leaves
- **THEN** no file is added

#### Scenario: Write in an empty day

- **WHEN** the user writes on Wednesday
- **THEN** the note of that day is created from the daily template

### Requirement: Unsaved text on the week page

Text of a day that could not be saved SHALL stay on this computer until the user saves or clears it, and SHALL get into the note only once. The week page SHALL list such text above the days, also when its day is not on the page or its note can't be read. The user SHALL be able to edit, save and discard each text there.

#### Scenario: Other names for daily notes

- **WHEN** a day could not be saved and the user then changes the names of daily notes
- **THEN** the week page shows the text with the path of its note, and the user can save or discard it

#### Scenario: A save fails while the user types

- **WHEN** the note of a day can't be made
- **THEN** the text and the cursor move to the list, and typing goes on there

#### Scenario: Undo after Discard

- **WHEN** the user discards such text and takes that back
- **THEN** the page shows the text again, also when its day is on the page by then

#### Scenario: Part of the text is in the note

- **WHEN** a note got the first words, a later save failed and the user saves the text from the list
- **THEN** the text is in the note once and nothing is left to save

### Requirement: Template for each folder

The user SHALL be able to choose a template for a folder. New notes there and in folders below without their own template SHALL start from it.

#### Scenario: New note in a folder

- **WHEN** the user adds a note in Meetings, which uses the template Meeting
- **THEN** the note starts with the filled template

#### Scenario: New note in a view of a folder

- **WHEN** the user adds a note in a view that filters on a folder with a template and on a property or tag
- **THEN** the note starts with the filled template and has the property and the tag

#### Scenario: Title that a file name can't have

- **WHEN** the title of the new note has characters that its file name can't have
- **THEN** the full title shows as a heading above the filled template, unless the template has it

#### Scenario: Template is gone

- **WHEN** the template was deleted
- **THEN** an empty note is added and Copper says why

### Requirement: Cards

Folders and saved views SHALL offer cards beside list, table and board. A card SHALL show the first picture, title, start of the text and tags, and SHALL work with the keyboard.

#### Scenario: Note without a picture

- **WHEN** a note has no picture
- **THEN** its card shows more text and no empty space

### Requirement: Recordings as text

Copper SHALL turn a recording in a note into text on this computer after a one-time download that the user agrees to. Each part SHALL carry its time, which plays the recording from there. Progress SHALL be shown and the work can be stopped.

#### Scenario: Time in a note window

- **WHEN** the user opens a time in a note window that does not show the player
- **THEN** the recording opens in the main window and plays from there

#### Scenario: Recording under another page

- **WHEN** a time starts a recording in a tab that a page such as the week covers
- **THEN** Copper leaves the page, so that the player shows

#### Scenario: Recording in a closed part of the note

- **WHEN** a time starts a recording in a closed callout or a folded section of the reading view
- **THEN** Copper opens them, so that the player shows

#### Scenario: Offline

- **WHEN** the model is there and the computer has no network
- **THEN** the text is still made

#### Scenario: Stopped download

- **WHEN** the user stops the download
- **THEN** no part of it is used later

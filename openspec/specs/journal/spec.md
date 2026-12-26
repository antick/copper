# Journal

## Purpose

Journal captures short, dated Markdown entries in a timeline, organized by inline tags and built-in views, stored as one file per entry under `.copper/journal/` in the Vault.

## Requirements

### Requirement: Entry storage
The system SHALL store each Journal entry as one Markdown file under `.copper/journal/` in the Vault, with frontmatter recording type, id, creation and update times and the pinned state, and SHALL allocate entry ids and paths only in the main process.

#### Scenario: Capture an entry
- **WHEN** the user saves a non-empty entry from the composer
- **THEN** a new Markdown file appears under `.copper/journal/entries/<year>/<month>/` and the entry is shown at the top of the timeline

#### Scenario: Capture completes after switching workspaces
- **WHEN** the user returns to Journal while an earlier capture is still saving
- **THEN** completion clears only the submitted draft and preserves any subsequent edits, even if the same text was retyped

#### Scenario: Repeated capture after returning
- **WHEN** the user returns while a capture is pending and tries to submit the unchanged draft again
- **THEN** only one entry is created, and a new edit or a failed save allows submission again

#### Scenario: Indexing fails after capture
- **WHEN** the file was saved but indexing failed
- **THEN** the composer clears and offers to retry indexing the same path without creating a second entry

#### Scenario: Indexing fails after a file change
- **WHEN** an edit, archive, restore or move to Trash succeeds but indexing fails
- **THEN** Journal shows the committed change and offers to repair the affected index paths without repeating the file operation
- **AND** a converted issue remains accessible while indexing is pending

#### Scenario: Leave during index repair
- **WHEN** the user leaves Journal during a repair
- **THEN** Copper refreshes entries and warnings before clearing the repair and retains the retry option if verification fails or a repaired file is unreadable

#### Scenario: Repeated repair after returning
- **WHEN** the user returns while a repair is pending
- **THEN** retry remains disabled for that Vault until the repair finishes
- **AND** completion clears only the repairs it verified, preserving newer repairs even for the same path

#### Scenario: Leading indentation
- **WHEN** an entry begins with an indented Markdown code example
- **THEN** capture preserves the indentation and the example adds no tags or checklist items

#### Scenario: Reject NUL characters
- **WHEN** a capture or edit contains a NUL character
- **THEN** Copper keeps the draft for correction without creating or overwriting a file

#### Scenario: Reject an empty entry
- **WHEN** a create request has a body that is empty after trimming
- **THEN** no file is written and the user sees that the entry is empty

#### Scenario: Act on the listed file
- **WHEN** the user acts on an entry, including one whose id also exists in the other storage folder or one filed under an unexpected month folder
- **THEN** the action applies to exactly that entry's file

#### Scenario: Reject a path outside Journal storage
- **WHEN** a request names a path that is not a Journal entry file
- **THEN** the main process rejects it without reading or writing any file

#### Scenario: Entry without a created time
- **WHEN** an entry file has no created time
- **THEN** the entry is dated by the capture time in its id, also after it is edited

### Requirement: Timeline
The system SHALL list entries newest first, grouped by local day, with pinned entries shown in a separate group above the rest.

#### Scenario: Timestamps with different UTC offsets
- **WHEN** entries use different UTC offsets
- **THEN** the timeline sorts by the instant each entry was created, newest first, breaking ties by descending entry id

#### Scenario: Pinned entry
- **WHEN** the user pins an entry
- **THEN** the entry appears in the Pinned group and keeps its pinned state after reload

#### Scenario: Older pinned entry
- **WHEN** a pinned entry is older than the first page of the timeline
- **THEN** it still appears in the Pinned group and only the day groups are paged

#### Scenario: Day changes while open
- **WHEN** Copper stays open past local midnight
- **THEN** Today, the day labels, the heatmap and the streak move to the new day

### Requirement: Editing with stale-write protection
The system SHALL save edits and checklist toggles only when the file on disk still matches the version the user edited.

#### Scenario: Missing revision
- **WHEN** an update arrives without a revision hash
- **THEN** Copper rejects it and leaves the entry untouched

#### Scenario: Edit an entry
- **WHEN** the user edits an entry and saves
- **THEN** the file body and update time change and the timeline shows the new text

#### Scenario: Edit completes after switching workspaces
- **WHEN** the user returns to a pending edit and continues typing
- **THEN** the earlier save cannot clear the newer draft, even after another workspace switch
- **AND** the pending edit cannot be submitted twice

#### Scenario: Windows line endings
- **WHEN** an entry with CRLF line endings is edited or a checklist item is toggled
- **THEN** the line break closing the frontmatter is excluded from the body and intentional blank lines are preserved

#### Scenario: External change during edit
- **WHEN** the entry file changed on disk after the user started editing and the user saves
- **THEN** the save is refused, the draft is kept, and the latest version is shown with a choice to discard the draft or replace the file with it

#### Scenario: Save again after a conflict
- **WHEN** the user presses Save again without choosing
- **THEN** the save is still refused and the change made elsewhere is kept

#### Scenario: Entry removed while editing
- **WHEN** an entry being edited is archived, moved or deleted by another program
- **THEN** the unsaved text is moved into the composer and the user is told

#### Scenario: Long checklist
- **WHEN** an entry contains many checklist items
- **THEN** rendering avoids scanning the preceding text for each checkbox and toggling the last item changes only its marker

#### Scenario: Toggle a checklist item
- **WHEN** the user ticks a checklist item in an entry
- **THEN** only that line changes from `- [ ]` to `- [x]` in the file, including items in numbered lists and quotes

### Requirement: Tags
The system SHALL treat `#tag` and nested `#parent/child` words in entry text as tags, ignoring headings and code, and SHALL show a tag tree with entry counts.

#### Scenario: Markdown links and tags
- **WHEN** Markdown links contain fragments, titles or reference definitions
- **THEN** hidden link metadata contributes no tags and ordinary parenthesized tags still count
- **AND** tags and wikilinks inside an explicit link label remain visible without adding nested controls

#### Scenario: Bounded tag paths
- **WHEN** a tag exceeds 200 characters or 16 slash-separated levels
- **THEN** it stays plain text and creates no sidebar or history destinations
- **AND** accepted tag paths can be restored from session history

#### Scenario: Filter-only parent
- **WHEN** a selected parent such as 2026 in #2026/work cannot stand alone as a tag
- **THEN** the composer explains that capture saves to All entries and does not append the parent
- **AND** entering a matching child tag keeps the new entry visible in the parent view

#### Scenario: Filter by tag
- **WHEN** the user selects a parent tag
- **THEN** the timeline shows entries tagged with that tag or any of its nested tags

### Requirement: Views and search
The system SHALL provide All entries, Today, Pinned, Open checklists and Archived views and SHALL filter the current view by text search.

#### Scenario: Open checklists
- **WHEN** the user opens the Open checklists view
- **THEN** only entries with at least one unticked checklist item are shown

#### Scenario: Saved entry hidden by search
- **WHEN** a search hides a newly captured entry
- **THEN** Show clears the search and opens All entries

### Requirement: Archive, restore and delete
The system SHALL move archived entries to `.copper/journal/archive/`, restore them to active storage, and delete entries by moving the file to the system Trash after confirmation.

#### Scenario: Archive and restore
- **WHEN** the user archives an entry and later restores it from the Archived view
- **THEN** the entry leaves the timeline, appears in Archived, and returns to the timeline with its id and text unchanged

#### Scenario: Delete
- **WHEN** the user confirms deletion of an entry
- **THEN** the file moves to the system Trash and the entry disappears from every view

### Requirement: Activity overview
The system SHALL show entry counts, tag counts, the current daily capture streak and a heatmap of entries per local day for recent weeks, counting active entries only.

#### Scenario: Capture today
- **WHEN** the user captures the first entry of the day
- **THEN** today's heatmap cell and the streak update without a reload

### Requirement: Conversion
The system SHALL convert an entry into a Tasks issue and promote an entry into a note.

#### Scenario: Convert to issue
- **WHEN** the user converts an entry to an issue
- **THEN** a new issue is created with the first line as its title and the entry text as its description, and the entry is archived

#### Scenario: Convert an indented Markdown example
- **WHEN** an entry begins with an indented code example
- **THEN** the issue description retains the indentation so example checklists remain code

#### Scenario: Archiving fails after the issue is created
- **WHEN** the issue is created but the entry cannot be archived
- **THEN** the user is told the issue was created and can open it, so a retry does not create a duplicate

#### Scenario: Promote to note
- **WHEN** the user promotes an entry to a note
- **THEN** a new note with the entry text is created at the Vault root and opens in Notes

#### Scenario: Promote a long Unicode title
- **WHEN** a title contains multibyte characters or needs a numbered suffix to avoid a collision
- **THEN** the generated name preserves complete Unicode code points and leaves room for the temporary filename within 255 UTF-8 bytes
- **AND** the note retains the full entry text

#### Scenario: Switch workspaces during promotion
- **WHEN** the user leaves and returns during note creation, indexing or cache refresh
- **THEN** the same Vault, entry path and revision cannot start a second promotion until the first settles
- **AND** file work completes without opening Notes after the user leaves Journal, changes views or opens a newer link

#### Scenario: Indexing fails after promotion
- **WHEN** the note is created but indexing fails
- **THEN** the user can open it and repeating promotion for the same revision in this session retries indexing the same path

#### Scenario: Previously promoted note is missing
- **WHEN** indexing failed after promotion and the user opens or retries the note after it was moved or deleted
- **THEN** Journal identifies the missing path and offers to create a new note only by explicit choice
- **AND** other read failures keep the existing retry without offering a duplicate

### Requirement: External changes
The system SHALL reindex and refresh Journal views when entry files change outside Copper.

#### Scenario: Refresh after indexing
- **WHEN** a Vault scan or manual rebuild finishes while Journal data is cached
- **THEN** the next Journal view reflects the indexed entries and current read warnings

#### Scenario: Edited in another app
- **WHEN** an entry file is edited by another program
- **THEN** the timeline shows the new text without restarting Copper

### Requirement: Unreadable entry files
The system SHALL list Markdown files in Journal storage that cannot be read as entries, with the reason, instead of omitting them silently.

#### Scenario: Warning lookup fails
- **WHEN** Copper can load entries but cannot check for unreadable files
- **THEN** readable entries stay visible and the user can retry the warning lookup separately

#### Scenario: External file fails text validation
- **WHEN** a Journal file contains invalid UTF-8 or NUL bytes, or exceeds 25 MiB
- **THEN** indexing removes any stale entry and reports the path and reason while keeping readable entries available
- **AND** indexing the corrected entry restores it and clears the warning

#### Scenario: Circular YAML aliases
- **WHEN** a Journal file contains circular frontmatter that the index cannot serialize
- **THEN** Copper reports that file and continues indexing the rest of the Vault
- **AND** the warning clears after the corrected entry is indexed

#### Scenario: Malformed entry file
- **WHEN** a file in a Journal month folder has malformed frontmatter, no `type: journal`, or a name that is not an entry id
- **THEN** Journal shows that the file could not be read, its path and why

### Requirement: Separation from Notes
The system SHALL keep Journal entries out of Notes surfaces, including search results, note lists, the file tree and backlinks.

#### Scenario: Extensionless note path
- **WHEN** a Journal entry links to `[[Work/Plan]]`
- **THEN** Copper checks exact Vault paths before matching paths in deeper folders
- **AND** at each step it prefers `.md` over `.markdown`

#### Scenario: Entry links to a note
- **WHEN** a Journal entry contains `[[Plan]]`
- **THEN** the Plan note's backlinks do not list the Journal entry, and the link from Journal opens Plan even when the Vault has more than 500 notes

### Requirement: Journal recovery and cross-workspace navigation
The system SHALL isolate entry drafts by Vault and path, preserve external changes and make conversion retries safe.

#### Scenario: Retry after archive collision
- **WHEN** the same entry revision is converted again after archiving failed
- **THEN** Copper reuses the existing issue and retries archiving, including after reload

#### Scenario: Rapid external change
- **WHEN** another program edits or deletes a recently saved entry
- **THEN** Journal refreshes even within the save echo window

#### Scenario: Copies with the same id
- **WHEN** two files share an entry id
- **THEN** their drafts remain separate and removing one recovers its draft

#### Scenario: Capture from Archived
- **WHEN** New Journal entry runs with Archived selected
- **THEN** All entries opens and the composer receives focus

#### Scenario: URLs inside Markdown
- **WHEN** a URL appears in a checklist, formatted text or an autolink
- **THEN** the address stays visible and only safe web URLs open as links
- **AND** an explicit link uses its destination even when its label contains another URL

#### Scenario: Indexed path contains a hash
- **WHEN** a Journal link resolves by title to a path containing `#`
- **THEN** Notes opens the full indexed path even if a shorter filename also exists

#### Scenario: Note titles
- **WHEN** a link names a note by title outside the recent 500
- **THEN** Journal can open the note and matching Journal headings cannot divert Notes backlinks

### Requirement: Safe conversion and indexing
Copper SHALL preserve newer entries during conversion, isolate Journal storage from Tasks discovery and report individual Journal read failures.

#### Scenario: Concurrent edit during conversion
- **WHEN** the source changes after issue creation
- **THEN** the newer entry remains active and the notice links to the created issue

#### Scenario: Unreadable file
- **WHEN** an individual Journal file cannot be read
- **THEN** readable files remain indexed, the path and reason are shown and the warning clears after recovery or removal

#### Scenario: Markdown examples
- **WHEN** headings or code contain tags or code contains checklist examples
- **THEN** these examples do not contribute tags or tasks

#### Scenario: Misplaced task metadata
- **WHEN** a Journal file declares issue or project metadata
- **THEN** it is reported as invalid Journal content and excluded from Tasks and ID allocation

### Requirement: Month calendar

The system SHALL let the user switch the Journal sidebar between the activity grid and a month
calendar that marks days with entries. Choosing a day SHALL show its entries. The choice SHALL be
stored in the Vault session.

#### Scenario: Open a day

- **WHEN** the user chooses December 24 in the calendar
- **THEN** the timeline shows only the entries of that day and Back returns to the previous view

#### Scenario: Keyboard

- **WHEN** a day has focus and the user presses an arrow key or Page Up
- **THEN** focus moves by a day, a week or a month

### Requirement: Formatting while writing

The system SHALL show formatting, images and link suggestions while the user writes or edits a Journal
entry. Pasted images SHALL be saved in the attachments folder and pasted formatted text SHALL become
Markdown. Entries SHALL show images from the Vault. Web images SHALL NOT be loaded.

#### Scenario: Paste a picture

- **WHEN** the user pastes an image and saves the entry
- **THEN** the timeline shows the image in the entry

#### Scenario: Image arrives after its entry

- **WHEN** an entry shows an image that is not in the Vault yet and the file then appears
- **THEN** the entry shows the image without opening Journal again

#### Scenario: Save with the keyboard

- **WHEN** the user presses Ctrl+Enter or Command+Enter
- **THEN** the entry is saved without an extra line

### Requirement: Quick capture

The system SHALL offer a small window that saves a Journal entry, a note or an issue without opening
the main window. It SHALL open from the shortcut in Settings, the command palette and `copper --capture`.

#### Scenario: Capture from another app

- **WHEN** the user opens the capture window, writes text and saves it
- **THEN** it is added as a Journal entry, unless another kind was chosen, to the Vault on screen or
  the last one used, and the window closes

#### Scenario: Copper is not running

- **WHEN** the user runs `copper --capture` while Copper is closed
- **THEN** only the capture window opens, and Copper quits after it closes

#### Scenario: Quit after a capture

- **WHEN** the user quits Copper after the capture window was opened
- **THEN** every window closes and Copper exits without an error

#### Scenario: Closed without saving

- **WHEN** the user presses Escape or closes the window with unsaved text
- **THEN** the text is there the next time the window opens for that Vault

#### Scenario: Entry can't be saved

- **WHEN** saving fails
- **THEN** the window stays open with the text and the reason

#### Scenario: No Vault yet

- **WHEN** no Vault was ever opened
- **THEN** the window says so and offers to open Copper

#### Scenario: Limited access

- **WHEN** the capture window asks for another Vault or for a command that it does not need
- **THEN** the main process refuses

#### Scenario: Save as a note

- **WHEN** the user picks Note
- **THEN** a new note named after the first line is created in the Inbox folder, or at the top of the
  Vault without one, and an existing note never changes

#### Scenario: Save as an issue

- **WHEN** the user picks Issue
- **THEN** the first line becomes the title, with typed shortcuts read from it, and the rest the
  description

#### Scenario: Next capture

- **WHEN** the window opens again
- **THEN** it saves the same kind as the last time

### Requirement: Copied text in Quick capture

The system SHALL let the user add the copied text to a capture. Filling it in at the start SHALL be
off by default.

#### Scenario: Add copied text

- **WHEN** the user chooses Add copied text
- **THEN** the text on the clipboard is added at the cursor

#### Scenario: Start with copied text

- **WHEN** the setting is on, there is no unsaved text and the capture window opens
- **THEN** the copied text is filled in and selected, so typing replaces it

#### Scenario: Text that was already used

- **WHEN** the window opens again and the clipboard has not changed since that text was offered
- **THEN** the window starts empty

#### Scenario: Shortcut while the window is open

- **WHEN** the user presses the shortcut again while the window shows untouched copied text
- **THEN** the text stays

#### Scenario: Private text

- **WHEN** the window closes without a change to the filled-in text, or a password manager marked the
  text as hidden
- **THEN** the text is not kept, and hidden text is not filled in

# Markdown editor

## Purpose

Copper edits vault Markdown with a CodeMirror 6-based editor that supports live preview, wiki links, attachments, autosave, and conflict-aware persistence coordinated with the main process.

## Requirements

### Requirement: Load and save note content

The system SHALL read note bodies through `read_file` and persist edits through `save_file` with optional expected content hash for revision checks.

#### Scenario: Save edited note

- **WHEN** the user edits a note and autosave runs with current contents
- **THEN** the renderer invokes `save_file` and the main process writes the Markdown atomically

### Requirement: Autosave queue

The system SHALL queue document saves so rapid edits coalesce and in-flight writes complete before conflicting operations run in the renderer.

#### Scenario: Rapid typing

- **WHEN** the user types continuously in the editor
- **THEN** the save queue batches writes without losing the latest document text

### Requirement: Live preview

The system SHALL render Markdown decorations for preview mode while preserving editable source in the same editor surface when preview is enabled.

#### Scenario: Toggle preview

- **WHEN** the user enables live preview for the active note
- **THEN** the editor applies live preview extensions without discarding unsaved source text

### Requirement: Wiki links and attachments

The system SHALL support wiki-style links in note content and accept dropped files as attachments imported into the configured attachment folder.

#### Scenario: Drop image into note

- **WHEN** the user drops a supported file onto the editor
- **THEN** the attachment is imported via `import_attachment` and the note receives a link to the stored file

### Requirement: Invalid frontmatter errors

The system SHALL detect frontmatter that cannot be parsed as YAML, show the file line and reason
in the editor and the Properties panel, and keep the frontmatter block visible in live preview
while it is invalid.

#### Scenario: YAML syntax error

- **WHEN** a note's frontmatter contains a YAML syntax error on line 3 of the file
- **THEN** the editor marks line 3 and shows the parser's reason below it, and the Properties
  panel reports "Invalid frontmatter on line 3" with the same reason

#### Scenario: Missing closing line

- **WHEN** a note starts with `---` and has no closing `---` line
- **THEN** the editor marks line 1 and explains that the closing line is missing

#### Scenario: Broken frontmatter stays visible

- **WHEN** live preview is on and the cursor is outside invalid frontmatter
- **THEN** the frontmatter lines stay visible instead of being hidden

#### Scenario: Error clears after the fix

- **WHEN** the user corrects the YAML
- **THEN** the marker and message disappear and live preview hides valid frontmatter again

### Requirement: Block moves

The system SHALL move the Markdown block at the cursor up or down past its neighboring block with
Alt+Up and Alt+Down, keeping the cursor inside the moved block. A block is a list item with its
nested items, a heading section, a task board, or a top-level paragraph, fenced code block, table,
quote or thematic break. Frontmatter never moves and nothing moves above it.

#### Scenario: Move a list item with its children

- **WHEN** the cursor is in a list item that has nested items and the user presses Alt+Down
- **THEN** the item and its nested items swap places with the next sibling item in the same list

#### Scenario: Ordered list numbers stay in order

- **WHEN** two numbered sibling items swap places
- **THEN** their numbers are exchanged so the list still reads in order

#### Scenario: Move a heading section

- **WHEN** the cursor is on a heading line and the user presses Alt+Up
- **THEN** the heading and everything under it, up to the next heading of the same or higher
  level, swaps places with the previous section of the same level under the same parent

#### Scenario: Move a paragraph or fence

- **WHEN** the cursor is in a top-level paragraph, fenced code block or table and the user presses
  Alt+Down
- **THEN** the whole block swaps places with the next top-level block and the blank lines between
  blocks stay in place

#### Scenario: Move past a task board

- **WHEN** a block or the selected lines move past a task board shown as columns
- **THEN** they land on its other side and the board's own Markdown stays the same

#### Scenario: Blocks without a blank line between them

- **WHEN** a move puts two blocks next to each other that Markdown would read as one
- **THEN** Copper adds a blank line between them

#### Scenario: No neighbor in that direction

- **WHEN** the block is already first or last among its siblings
- **THEN** nothing changes

#### Scenario: Plain lines

- **WHEN** the cursor is on a blank line or the selection spans more than one block
- **THEN** Alt+Up and Alt+Down move whole lines as before

#### Scenario: One undo step

- **WHEN** the user undoes a block move
- **THEN** the document and cursor return to their state before the move

### Requirement: Block drag handle

The system SHALL show a drag handle beside the block under the pointer in live preview and SHALL
move the block to the position where it is dropped among its siblings, with a drop indicator
while dragging.

#### Scenario: Drag a list item

- **WHEN** the user drags the handle of a list item and drops it between two other items in the
  same list
- **THEN** the item and its nested items move there in one undoable change

#### Scenario: Cancel a drag

- **WHEN** the user presses Escape or drops outside a valid position
- **THEN** the document is unchanged

#### Scenario: Read-only note

- **WHEN** the note is read-only
- **THEN** no drag handle is shown

### Requirement: Open links from the editor

The system SHALL open the link under the pointer when the user Cmd+clicks (macOS) or Ctrl+clicks
it in the editor, while a plain click keeps placing the cursor.

#### Scenario: Open a Vault file

- **WHEN** the user Cmd/Ctrl+clicks a Markdown link to a Vault file
- **THEN** the file opens, and a `file.pdf#page=N` link opens the PDF reader at that page

#### Scenario: Open a wiki link

- **WHEN** the user Cmd/Ctrl+clicks `[[Note]]`
- **THEN** the note with that path or title opens, or the user sees that no note has that name

#### Scenario: Open a web link

- **WHEN** the user Cmd/Ctrl+clicks an http or https link
- **THEN** it opens in the system browser, and links with other schemes do nothing

#### Scenario: Picture that is a link

- **WHEN** the user opens or removes the link of `[![pic](p.png)](https://a.b)`
- **THEN** the web address opens, and without the link the picture stays

#### Scenario: Plain click

- **WHEN** the user clicks a link without the modifier
- **THEN** the cursor moves into the link and nothing opens

### Requirement: Link suggestions

The system SHALL suggest notes after `[[` in a Markdown note, matched by title, file name, `aliases`
and path, and headings by their text. `Note#` SHALL list the headings of that note and `#` those of
the current note. The inserted link SHALL lead to the chosen note: the file name when no other note
answers to it, the Vault path otherwise, and a Markdown link when the name does not fit in a wiki
link. Code SHALL get no suggestions.

#### Scenario: Another name

- **WHEN** a note `Packing` has the alias `Luggage` and the user types `[[lug` and accepts
- **THEN** the note contains `[[Packing|Luggage]]`

#### Scenario: Two notes with one name

- **WHEN** `A/Same.md` and `B/Same.md` exist and the user picks the second
- **THEN** the note contains `[[B/Same]]`

#### Scenario: Heading link

- **WHEN** the user opens `[[Note#Heading]]`
- **THEN** the note opens with that heading at the top

#### Scenario: Note with a task board

- **WHEN** the user types `[[Note#` and the note has a task board
- **THEN** the note's headings are suggested without the board's columns

### Requirement: Templates

The system SHALL offer the Markdown notes in the templates folder in the `/` menu and in New note
from template. `{{title}}`, `{{date}}`, `{{time}}` and `{{date:FORMAT}}` SHALL be filled in. Inserting
a template into a note that already has text SHALL leave out the template's properties.

#### Scenario: New note from a template

- **WHEN** the user picks a template and names the note `Kickoff`
- **THEN** a note `Kickoff.md` opens with the template's text, its fields filled in

#### Scenario: Templates among other notes

- **WHEN** the user opens All Notes, or a view without a search text or a folder filter
- **THEN** templates are not listed or counted, while search and the templates folder still show them

#### Scenario: No templates yet

- **WHEN** the templates folder has no notes
- **THEN** the dialog explains the folder and can create a sample template

### Requirement: Quiet writing

The system SHALL offer a mode that shows only the note being written, fades everything but the
current sentence or paragraph, keeps the cursor in the middle of the screen while typing, and ends
with Escape. Text SHALL fade more the further it is from the current line.

#### Scenario: Leave

- **WHEN** the user presses Escape and no menu or search in the note is open
- **THEN** the normal window comes back with the cursor where it was

#### Scenario: Far from the cursor

- **WHEN** a line is many lines away from the current one
- **THEN** it is fainter than a line near the cursor

### Requirement: Editor context menu

The system SHALL offer clipboard actions, formats, line kinds, a link to the current heading, AI
actions when a provider is set up and Create issue from text when a Markdown note is right-clicked.
Right-clicking a selection SHALL keep it.

#### Scenario: Copy a heading link

- **WHEN** the user right-clicks in a section and chooses Copy link to this heading
- **THEN** the clipboard holds `[[Note#Heading]]`

### Requirement: Mini outline

The system SHALL show a mark for each heading at the edge of a note with two or more headings,
highlight the section on screen and list the headings on hover or keyboard focus. Choosing one SHALL
go to it.

#### Scenario: Headings in code

- **WHEN** a code block contains a line that starts with `#`
- **THEN** the outline leaves it out

### Requirement: Paste images

The system SHALL save an image pasted into a note in the attachments folder under a free name and
show it in the note. The file type SHALL follow the image's contents. Images over 20 MB and other
formats SHALL be refused with the reason. When the clipboard also holds text, the text SHALL be
pasted.

#### Scenario: Paste a screenshot

- **WHEN** the user pastes a copied screenshot
- **THEN** a PNG file appears in the attachments folder and the note shows it at the cursor

### Requirement: Paste formatted text

The system SHALL paste formatted text as Markdown, with its headings, lists, links, tables, code and
emphasis. Scripts, embedded data and links that are not web or mail addresses SHALL be left out.
Code blocks, inline code and properties SHALL take plain text, and so SHALL Paste as plain text.

#### Scenario: Copied from a web page

- **WHEN** the user pastes a heading, a link and a table copied from a page
- **THEN** the note contains them as Markdown and nothing is downloaded

#### Scenario: Plain text

- **WHEN** the user pastes the same content with Ctrl+Shift+V
- **THEN** only its text is pasted

### Requirement: Formatting shortcuts

The system SHALL offer keys for bold, italic, strikethrough, code, links, three heading levels,
lists, tasks and quotes in the Markdown editor, list them in Settings, and remove a format when its
key is used again. A key the editor used SHALL NOT also run an app command.

#### Scenario: Bold does not touch the sidebar

- **WHEN** the user presses Ctrl+B in the editor
- **THEN** the text becomes bold and the left sidebar stays as it is

#### Scenario: Italic beside italic

- **WHEN** the selected text touches other italic text and the user presses Ctrl+I twice
- **THEN** the text becomes italic on its own and then goes back to how it was

#### Scenario: Link or command palette

- **WHEN** the user presses Ctrl+K in the editor
- **THEN** selected text becomes a link, and without a selection the command palette opens

### Requirement: Image sizes

The system SHALL let the user resize an image in a note by dragging a corner or choosing a size, and
SHALL store the width after the image's text, such as `![Map|400](map.png)`. Reading mode and exports
SHALL use the width.

#### Scenario: Drag a corner

- **WHEN** the user drags a corner until the image is 400 pixels wide
- **THEN** the image's text ends in `|400` and one undo brings the old size back

#### Scenario: Back to the default

- **WHEN** the user chooses Auto
- **THEN** the width is removed from the note

### Requirement: Task boards

The system SHALL show a checklist between `<!-- task-board -->` and `<!-- /task-board -->` as columns
of cards, one column for each heading. Tasks and columns can be added, edited, moved and deleted, by
pointer and by menu. Lines the board does not know SHALL be kept, counted where they are and named
when deleting would remove them. A task SHALL be checked when it moves
into a column named Done, Complete, Completed or Finished, and unchecked when it leaves.

#### Scenario: Drag a task to Done

- **WHEN** the user drags a card from To do to Done
- **THEN** its line moves under the Done heading as `- [x]`, and one undo puts it back

#### Scenario: Column without a name

- **WHEN** a board has a heading without text and the user changes any task
- **THEN** the column keeps its place and its tasks

#### Scenario: Lines below a task

- **WHEN** a task has two lines of notes or subtasks below it
- **THEN** its card says 2 more lines, choosing that shows the board as Markdown, and the menu offers
  Delete task and 2 lines below it

#### Scenario: Edit as Markdown

- **WHEN** the user chooses Edit as Markdown
- **THEN** the headings and tasks show as text until the user shows the board again

#### Scenario: Edit beside a board

- **WHEN** the user types, formats or deletes text right beside a board shown as columns
- **THEN** the text stays on lines of its own and the board stays a board

#### Scenario: Delete the line of a board

- **WHEN** the cursor is right beside a board shown as columns and the user deletes the line
- **THEN** the whole board is deleted in one undo step

#### Scenario: Fold or reorder sections

- **WHEN** the user folds a section that holds a board, or reorders sections in reading mode
- **THEN** the board stays whole and with its section, and its columns are not listed as sections

#### Scenario: Other checklists

- **WHEN** a checklist is not between the comments
- **THEN** it stays an ordinary checklist

### Requirement: Large first letter

The system SHALL draw the first letter of a note's first paragraph large when the property `dropCap`
is true, in the editor, reading mode and exports. The note's menu SHALL turn it on and off.

#### Scenario: Turn off

- **WHEN** the user turns the large first letter off
- **THEN** the property is removed and the text does not change

### Requirement: Whole web addresses

Live preview SHALL show every character of a web address or link target.

#### Scenario: Underscores

- **WHEN** a note has `https://example.com/a_b_c`
- **THEN** the underscores stay visible

### Requirement: Link previews

The system SHALL show the title, folder and start of a linked note while the pointer rests on its
link in the editor.

#### Scenario: Link to a heading

- **WHEN** the link names a heading of the note
- **THEN** the preview starts at that heading

#### Scenario: Nothing to show

- **WHEN** the link leads nowhere or to a web address
- **THEN** no preview appears

#### Scenario: Private by default

- **WHEN** the linked note has images or links
- **THEN** the preview loads and opens none of them

### Requirement: Tables while writing

The system SHALL draw Markdown tables in live preview and show their Markdown while the cursor is in
them. The file SHALL NOT change by drawing.

#### Scenario: Edit a cell

- **WHEN** the user clicks a cell
- **THEN** the Markdown shows with the cursor in that cell

#### Scenario: Reach a table by keyboard

- **WHEN** the cursor is on the line beside a table and the user presses the arrow key toward it
- **THEN** the cursor goes into the table

#### Scenario: Tables in code

- **WHEN** a table is inside a code block or the properties
- **THEN** it stays as written

### Requirement: Callouts and quiet marks

The system SHALL style quotes and callouts, show wiki links by name, and show the due date and
priority of a to-do as labels. The line with the cursor SHALL show its Markdown.

#### Scenario: Callout

- **WHEN** a quote starts with a known type such as `[!warning]`
- **THEN** it has a color and a title in live preview and in reading mode

#### Scenario: Invalid date

- **WHEN** the due date of a to-do does not exist
- **THEN** it stays as written

### Requirement: Format bar

The system SHALL show a bar with formatting controls over the bottom of the note being edited, and
SHALL let the user turn it off for all notes.

#### Scenario: Format the selection

- **WHEN** the user clicks a format with text selected
- **THEN** the text gets the format, stays selected and the note keeps the focus, and another click
  removes the format

#### Scenario: Formats at the cursor

- **WHEN** the cursor moves into formatted text, a list, a task, a quote or a heading
- **THEN** the bar shows that format as on

#### Scenario: Keyboard

- **WHEN** the bar has the focus
- **THEN** the arrow keys move between its controls and Escape returns to the note

#### Scenario: Out of the way

- **WHEN** the note is in reading mode or quiet writing, or another pane has the focus
- **THEN** the bar is not shown, and while it is shown it does not cover the line being written

#### Scenario: Locked note

- **WHEN** the note can't be edited
- **THEN** the controls change nothing

### Requirement: Calculations

The system SHALL offer the answer to an expression that is followed by `=` at the end of a line. It
SHALL support named values, percentages, units and functions, and SHALL work without the network.

#### Scenario: Add an answer

- **WHEN** the cursor is after `120 * 3 =` and the user presses Tab or clicks the offered answer
- **THEN** the note reads `120 * 3 = 360`

#### Scenario: Named values

- **WHEN** a line says `Days = 3` and another line ends with `Days * 100 =`
- **THEN** the offered answer is 300

#### Scenario: Numbers change

- **WHEN** the user changes a number or named value that an added answer depends on
- **THEN** the answer changes in the same edit, and one undo restores both

#### Scenario: Own answer

- **WHEN** the text after `=` is not what the expression gives
- **THEN** Copper leaves it as it is

#### Scenario: Not a calculation

- **WHEN** the line is in a code block or the properties, or can't be calculated
- **THEN** no answer appears and nothing changes

#### Scenario: Turned off

- **WHEN** Calculations is off in Settings
- **THEN** no answers are offered or changed

### Requirement: Signs that are text

The system SHALL show `*` and `_` in live preview where they do not mark bold or italic text.

#### Scenario: Multiplication and names

- **WHEN** a line has `2 * 3` or `snake_case`
- **THEN** both signs are shown

### Requirement: Code language suggestions

The system SHALL offer a language for a code block that has none, while the cursor is in the block
and its text clearly looks like that language.

#### Scenario: Take the suggestion

- **WHEN** the user clicks the suggestion, or presses Tab at the end of the opening fence
- **THEN** the language is written after the fence

#### Scenario: Unclear text

- **WHEN** the text is short, plain or fits several languages
- **THEN** no language is offered

### Requirement: Formulas and diagrams while writing

Live preview SHALL draw formulas and Mermaid diagrams where the cursor is not inside them, SHALL show their source for editing, and SHALL keep the last correct drawing with the reason while the source has a mistake.

#### Scenario: Edit a formula

- **WHEN** the cursor enters a drawn formula
- **THEN** its source can be edited and the drawing stays visible for a block

#### Scenario: Money in text

- **WHEN** a line says `it cost $5 and $10`
- **THEN** nothing is drawn as a formula

#### Scenario: Half typed diagram

- **WHEN** the source stops being valid
- **THEN** the last drawing stays and the reason is shown

#### Scenario: Formula on its own line

- **WHEN** the user puts a formula from the middle of a sentence on its own line
- **THEN** the text before and after it stays in its own paragraphs and the formula is drawn

### Requirement: Edit tables in place

The user SHALL be able to edit a table cell without showing the Markdown, move between cells with Tab, Shift+Tab, Enter and the arrow keys, add and delete rows and columns, and align a column. Every structure change SHALL be one undo step.

#### Scenario: Type in a cell

- **WHEN** the user clicks a cell and types a vertical bar
- **THEN** the table keeps its columns and the bar is saved escaped

#### Scenario: Row with too many cells

- **WHEN** a row has more cells than the header and the table changes shape
- **THEN** the extra cells stay in the Markdown

#### Scenario: Clear a cell at the edge

- **WHEN** a table has no outer bars and the user clears its first or last cell
- **THEN** the cell stays empty in its place and the other cells keep their columns

#### Scenario: Tab in the last cell

- **WHEN** the user presses Tab in the last cell
- **THEN** a row is added and its first cell has the cursor

#### Scenario: Edit as Markdown

- **WHEN** the user chooses Edit as Markdown
- **THEN** the source of the table is shown

#### Scenario: Locked note

- **WHEN** the note cannot be edited
- **THEN** cells cannot be changed

### Requirement: More blocks in the slash menu

The slash menu SHALL offer callout, formula, diagram, footnote, image, link, contents and calculation besides the existing blocks.

#### Scenario: Insert a callout

- **WHEN** the user picks Callout
- **THEN** a callout is inserted with the cursor in its text

### Requirement: Footnotes

Inserting a footnote SHALL use the next free number, add its text at the end of the note and move the cursor there. Selected text SHALL become the text of the footnote.

#### Scenario: Existing footnotes

- **WHEN** a note has footnotes 1 and 3 and the user inserts one
- **THEN** the new footnote is number 4 and no other changes

### Requirement: Formula suggestions

Inside a formula a backslash SHALL list commands with their symbol, filter while typing, and place the cursor in the first gap.

#### Scenario: Insert a fraction

- **WHEN** the user picks the fraction command
- **THEN** it is inserted with the cursor between the first braces

### Requirement: Closing pairs

The editor SHALL close brackets, double quotes and backticks, wrap a selection with them, and remove an empty pair with Backspace. An apostrophe in a word SHALL stay single.

#### Scenario: Wrap a selection

- **WHEN** text is selected and the user types an opening bracket
- **THEN** the text is inside the pair and stays selected

### Requirement: Contents block

A line with only `[toc]` SHALL show the headings of the note as links in live preview, reading mode and exports.

#### Scenario: Heading renamed

- **WHEN** the user renames a heading
- **THEN** the contents show the new name

### Requirement: Word count while writing

The editor SHALL show the words and reading time of a note, and of the selection when there is one, without properties.

#### Scenario: Selection

- **WHEN** the user selects three words
- **THEN** the count says that three words are selected

### Requirement: Spell check

The editor SHALL mark misspelled words with the languages of the system, offer corrections and adding a word in the context menu, and SHALL let the user turn it off. Checking SHALL happen on the device.

#### Scenario: Correct a word

- **WHEN** the user picks a correction
- **THEN** the word changes as one undo step

### Requirement: Copy with formatting

Copying Markdown from the editor SHALL put the Markdown and formatted text on the clipboard.

#### Scenario: Paste in an email

- **WHEN** a copied heading and list are pasted in an app that takes formatted text
- **THEN** they arrive as a heading and a list

#### Scenario: Paste in Copper

- **WHEN** the same text is pasted in a note
- **THEN** the original Markdown arrives

### Requirement: Right-to-left text

Each paragraph, heading, list item and table cell SHALL follow the direction of its first strong character in the editor and reading mode.

#### Scenario: Mixed note

- **WHEN** a note has an Arabic paragraph below an English one
- **THEN** only the Arabic paragraph is right-to-left

### Requirement: Several cursors

The editor SHALL accept several cursors and selections, added with Alt and a click, above or below with the keyboard, or at the next match of a word. The status bar SHALL show how many there are, and Escape SHALL leave one.

#### Scenario: Type in two places

- **WHEN** the user types with two cursors
- **THEN** the text appears at both, and one undo removes it from both

#### Scenario: Format several selections

- **WHEN** the user makes several selected words bold
- **THEN** all of them are bold and stay selected, and the same command takes it away again

### Requirement: Shortcuts that the user chooses

The user SHALL be able to change, turn off and reset the shortcut of each command of the app and the editor, SHALL see which command loses a key, and SHALL see all working keys on one sheet. Vim keys SHALL be available as an option.

#### Scenario: Key already used

- **WHEN** the user gives "New note" the key of "Save"
- **THEN** "New note" uses it, "Save" has none, and the page says so

#### Scenario: Keys for tabs while writing on a Mac

- **WHEN** the user presses Command, Shift and a bracket in a note on a Mac
- **THEN** the next or previous tab opens and no text folds

#### Scenario: Reset a key that is used

- **WHEN** the user then resets the shortcut of "Save"
- **THEN** "Save" has its first key again, "New note" has none, and the page says so

#### Scenario: Open editor

- **WHEN** the key of a format changes while a note is open
- **THEN** the new key works in that note at once

#### Scenario: Keyboard of another country

- **WHEN** the user presses Ctrl and the minus key on a keyboard that has it where others have `/`
- **THEN** the shortcut of `/` does not run, because the sign that a key types counts

### Requirement: One part of a note

The user SHALL be able to show only a section, a list item or chosen lines, with the headings above them as a way back. The hidden text SHALL stay in the note. Folds SHALL still be there when the note opens again, and the user SHALL be able to fold to a heading level.

#### Scenario: Delete at the edge of a zoomed section

- **WHEN** only a section is on screen and the user deletes at its start or its end
- **THEN** the hidden text around it stays as it is

#### Scenario: Zoom into a section

- **WHEN** the user zooms into a section and selects everything
- **THEN** only the text of that section is selected

#### Scenario: Folds after a restart

- **WHEN** the user folds a section and opens the note again later
- **THEN** the section is folded, also when text above it changed, a callout in the note starts closed or the note got another name

### Requirement: Source and result together

The user SHALL be able to see the Markdown of a note beside its result. The result SHALL follow the text and the place of the editor.

#### Scenario: Scroll

- **WHEN** the user scrolls the Markdown
- **THEN** the result shows the same part

### Requirement: Work with table cells

The user SHALL be able to drag rows and columns, move them with keys, select several cells, and copy, clear and paste them. Cells from a spreadsheet SHALL go into the cells of the table, and the table SHALL grow for them.

#### Scenario: Paste a passage into a cell

- **WHEN** the user pastes text with line breaks, without a table or tabs between its words, while writing in a cell
- **THEN** the text goes into that cell at the cursor and the other cells stay as they are

#### Scenario: Paste a larger range

- **WHEN** the user pastes three rows into the last row of a table
- **THEN** the table gets two more rows

### Requirement: Note check

The user SHALL be able to check a note for broken links, missing pictures, headings that skip a level, footnotes without text, and Markdown that does not work, SHALL go to each place, and SHALL correct mistakes that have one clear correction.

#### Scenario: Correct a to-do

- **WHEN** a line starts with `-[ ]`
- **THEN** the check offers to add the missing space

#### Scenario: Code in a link, heading or list item

- **WHEN** a link, a heading or the start of a list item holds code
- **THEN** the code counts as text, and a correction keeps it

### Requirement: Move parts of notes

The user SHALL be able to move a section or selected text to a new note or another note, split a note at its headings, and merge a note into another one. Relative links SHALL keep their targets. After a merge, links to the old note SHALL lead to the new one and the old note SHALL be in Archive with its comments. Footnotes SHALL go with the text that uses them. A heading that a file name can't hold SHALL stay as the title of its new note.

#### Scenario: Notes with the same name

- **WHEN** the user moves, splits or merges notes and another note has the same name
- **THEN** each new link opens the right note, and links to the other note stay as they are

#### Scenario: Both notes have the same footnote

- **WHEN** the user merges a note into one that also has a footnote `1`
- **THEN** the added footnote gets a free number, and both keep their own text

#### Scenario: Two footnotes with one number in a note

- **WHEN** the user moves or splits a note that has two texts for footnote `1`
- **THEN** the text that shows goes with its use, and the other one stays where it was

#### Scenario: Footnote at the end of the note

- **WHEN** the user moves a section whose footnote has its text elsewhere in the note
- **THEN** the text goes with the section, and it also stays where the note still uses it

#### Scenario: Section to a new note

- **WHEN** the user moves a section to a new note
- **THEN** a link to that note takes its place

#### Scenario: Note changed meanwhile

- **WHEN** the note changes while the name is asked for
- **THEN** no text is taken away and Copper says so

### Requirement: Callouts that close

A callout with `-` after its type SHALL start closed and one with `+` SHALL start open, in the editor, in reading mode and in exports. Opening one SHALL NOT change the note.

#### Scenario: Closed callout

- **WHEN** a note holds `> [!tip]- Title`
- **THEN** only the title shows until the user opens it

#### Scenario: Closed callout on paper

- **WHEN** a note with a closed callout or closed long code is exported as PDF, printed or saved as a picture
- **THEN** the result holds all of its text

#### Scenario: Callout in a code block

- **WHEN** a code block shows how to write a closed callout
- **THEN** the lines of the example stay open

### Requirement: Link and picture tools

A click on a link SHALL offer to open, edit, copy and remove it. Changing its words SHALL keep its title and the cells of a table around it. An address that is pasted over words SHALL make them a link. A picture SHALL have a menu to view, copy, resize, describe and remove it.

#### Scenario: Paste an address over words

- **WHEN** the user selects a word and pastes a web address
- **THEN** the word becomes a link to it

#### Scenario: Paste an address inside a link or formula

- **WHEN** the selected text is part of a link, an address or a formula
- **THEN** the address takes its place as plain text

### Requirement: Text commands

The editor SHALL offer commands to highlight text, clear formatting, change letter case, select, copy and delete blocks and sentences, and copy text as Markdown, plain text or HTML. Keys that a command starts with SHALL NOT type a letter or an accent on that system. Tab SHALL move list items in and out and leave other text to the page. Selected text SHALL show a bar with formats, which the user can turn off.

#### Scenario: Tab in plain text

- **WHEN** the user presses Tab in a paragraph
- **THEN** the focus moves on and the text stays

#### Scenario: Tab in a numbered list

- **WHEN** the user presses Tab on the second item of a numbered list
- **THEN** the item and all in it move below the first item, also in reading mode and exports
- **AND** the numbers of both lists go on without a gap

#### Scenario: Tab in a list in a quote or callout

- **WHEN** the user presses Tab or Shift+Tab on an item of a list in a quote or callout
- **THEN** the item moves in or out inside the quote, and the quote marks stay

#### Scenario: Tab with paragraphs or a first item

- **WHEN** the user selects paragraphs, or the first item of a list, and presses Tab
- **THEN** no text gets spaces that would make it a code block

#### Scenario: Delete the last item of a list

- **WHEN** the user deletes the last item of a list and a paragraph follows the list
- **THEN** the paragraph stays apart from the list

#### Scenario: Sentence in a list or table

- **WHEN** the user deletes a sentence in a list item, a heading or a table cell
- **THEN** the other items, lines and cells stay

#### Scenario: Sentence among other marks

- **WHEN** the deleted sentence is in a callout, a footnote or bold text, or before the name of a paragraph
- **THEN** the title, the footnote and the name stay, and no mark is left without its other half

#### Scenario: Whole lines are selected

- **WHEN** a selection ends at the start of a line and a command deletes, copies, moves or shows the selected lines
- **THEN** that line is left alone

#### Scenario: Links and pictures among the words

- **WHEN** the user changes the letter case or clears the formatting of text with links, pictures or code
- **THEN** addresses, file names and pictures stay as they are

### Requirement: Formula editor

The user SHALL be able to write and change formulas the way they look, with their LaTeX beside them.

#### Scenario: Change a formula

- **WHEN** the cursor is in a formula and the user opens the editor
- **THEN** the formula is there, and saving changes only that formula

### Requirement: Help while writing

The editor SHALL offer emoji after a colon and two letters, SHALL show a footnote when the pointer rests on its number, SHALL show the color that inline code names, and SHALL show an example of each block in the `/` menu. Reading mode SHALL close code longer than 30 lines, with a button for the rest.

#### Scenario: Time of day

- **WHEN** the user types `10:30`
- **THEN** no emoji are offered

### Requirement: Comments, versions and cuts in the Vault

Comments on passages, other versions of a phrase, and text that the user moved to the cuts SHALL be saved in the Vault beside the notes, SHALL follow renamed notes, and SHALL NOT change the Markdown of the note. Comments SHALL show in the margin. Comments from earlier Copper versions SHALL move into the Vault.

#### Scenario: Other computer

- **WHEN** a synced Vault brings a new comment and the user returns to Copper
- **THEN** the comment shows in the open note

#### Scenario: Removed on another computer

- **WHEN** the last comment or cut of a note was removed on another computer while Copper was closed
- **THEN** Copper removes its copy at the next start and does not write it to the Vault again

#### Scenario: Comment in another window

- **WHEN** the user comments on a note in a window of its own and returns to the main window
- **THEN** both windows show the comment and it is in the Vault

#### Scenario: Damaged file

- **WHEN** the file with the comments of a note cannot be read
- **THEN** Copper keeps its copy of these comments

#### Scenario: Another version of a phrase

- **WHEN** the user writes another version of a phrase and then picks the first one
- **THEN** the first text is in the note again and the second one is kept

#### Scenario: Cuts

- **WHEN** the user moves a paragraph to the cuts
- **THEN** it leaves the note, and one click puts it at the cursor

### Requirement: Writing checks without AI

The user SHALL be able to check a note for long sentences, repeated words and, in English, passive voice, fillers, adverbs and hard words, without sending text anywhere.

#### Scenario: Code

- **WHEN** a note holds a long code block
- **THEN** the check says nothing about it

#### Scenario: Something between two equal words

- **WHEN** code, a formula, an address or a format mark stands between two equal words, as in ``"`a` and `b` and `c`"``
- **THEN** they are no repeated word, and no correction removes what stands between them

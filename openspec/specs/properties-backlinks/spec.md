# Properties and backlinks

## Purpose

Notes expose structured frontmatter properties and inbound links so users can filter, organize, and navigate related Markdown without leaving the vault workspace.

## Requirements

### Requirement: Read properties

The system SHALL parse YAML frontmatter for a note path and return property values through `read_properties`.

#### Scenario: Open properties pane

- **WHEN** the user selects a note with frontmatter
- **THEN** the properties panel shows fields loaded via `read_properties`

### Requirement: Update properties

The system SHALL merge property updates through `update_properties` while preserving note body content outside frontmatter.

#### Scenario: Edit property field

- **WHEN** the user changes a property value in the panel
- **THEN** the renderer invokes `update_properties` and the note file frontmatter reflects the new value

### Requirement: Backlinks

The system SHALL list notes linking to the active path through `list_backlinks` for display in the backlinks section.

#### Scenario: View backlinks

- **WHEN** the user opens a note that other notes link to
- **THEN** the backlinks section lists incoming links from `list_backlinks`

### Requirement: Link extraction

The main process SHALL extract wiki and Markdown links from note content when indexing so backlink queries stay consistent with file contents.

#### Scenario: New wiki link saved

- **WHEN** the user saves a note containing a new wiki link to another note
- **THEN** a subsequent `list_backlinks` call on the target path includes the referencing note

### Requirement: Property suggestions

The system SHALL suggest property names and values already used in the Vault, most used first. A
suggestion SHALL never stop the user from entering a new name or value.

#### Scenario: Existing name

- **WHEN** the user adds a property and types `bud` while other notes use `budget`
- **THEN** `budget` is offered with the number of notes that use it

### Requirement: Backlinks from labelled links

The system SHALL count `[[Note|label]]` and `[[Note#Heading|label]]` as links to `Note`.

#### Scenario: Labelled link

- **WHEN** a note contains `[[Packing|the bags]]`
- **THEN** it is listed in the backlinks of `Packing`

### Requirement: Unlinked mentions

The system SHALL list notes that contain the title or file name of the open note and have no link to
it, and SHALL turn those mentions into links on request.

#### Scenario: What counts

- **WHEN** the name is in code, a heading, properties, a web address or another link
- **THEN** it is not a mention

#### Scenario: Link all

- **WHEN** the user links the mentions of several notes
- **THEN** Copper asks first, keeps the words as written, and says how many notes changed and failed

#### Scenario: Mention in a table

- **WHEN** a mention in a table becomes a link
- **THEN** the table keeps its cells, also between other links or code in the same cell

#### Scenario: Left out

- **WHEN** a note is archived, hidden, a template or a Journal entry
- **THEN** its mentions are not listed

### Requirement: Date property

The system SHALL change the Date property only when the user picks, completes or clears a date, and
SHALL save a property in the note where it was changed.

#### Scenario: Half a date

- **WHEN** the user leaves the field with half a date, or presses Escape
- **THEN** the property stays as it was

#### Scenario: Only visited

- **WHEN** the property has a time or is written in words, and the user goes through the field
- **THEN** nothing is written

#### Scenario: Another note opens

- **WHEN** another note opens while a change is being saved
- **THEN** the change goes to the note where it was made

### Requirement: Accurate heading references
Backlinks SHALL exclude wiki examples in code and prefer the resolved destination over filename matches.

#### Scenario: Literal links
- **WHEN** a note mixes fenced or inline examples with a genuine wiki link
- **THEN** only the genuine link contributes a reference and its excerpt retains the original text

#### Scenario: Duplicate names
- **WHEN** two notes have the same filename and heading
- **THEN** a resolved reference appears only on its destination and follows resolution changes after removal

### Requirement: Preserve Markdown link targets
Copper SHALL respect Markdown block boundaries for inline code and resolve copied heading IDs consistently in the editor and outline.

#### Scenario: Separate paragraphs
- **WHEN** unmatched backticks in different paragraphs surround a genuine link
- **THEN** indexing and reviewed renames include the link while ignoring links inside multiline code spans

#### Scenario: Repeated heading
- **WHEN** a link addresses the second occurrence of a heading by its generated ID
- **THEN** the editor navigates to that occurrence and the outline counts the reference there

### Requirement: Literal code and rendered labels
Copper SHALL exclude indented code and respect escaped backticks when indexing and rewriting links. Editor heading IDs SHALL use visible labels for emphasis and links.

#### Scenario: Literal examples
- **WHEN** a genuine link appears beside an escaped backtick, an inline example or an indented code block
- **THEN** only the genuine link contributes a backlink and follows a rename

#### Scenario: Formatted duplicate
- **WHEN** repeated headings use emphasis or Markdown links
- **THEN** copied IDs select the same occurrence in the editor, outline and reader

### Requirement: Links in table cells and reference headings
Copper SHALL exclude inline code in Markdown table cells from indexing and renames and use the document’s reference definitions for heading IDs.

#### Scenario: Table with code and a genuine reference
- **WHEN** a Markdown table contains code examples and real links in neighboring cells
- **THEN** only the real links contribute backlinks and follow renames, preserving escaped pipes and original line endings

#### Scenario: A heading uses a reference definition
- **WHEN** a reference-style link in a heading resolves to the same visible label as a later heading
- **THEN** reader links, editor navigation and outline counts use the same IDs for both occurrences

### Requirement: Emoji heading navigation and backlink sections
Copper SHALL resolve copied section IDs using expanded emoji and identify backlink source sections from Markdown heading blocks.

#### Scenario: Emoji in a repeated heading
- **WHEN** Budget:rocket: precedes Budget
- **THEN** budget-1 targets the second section in the editor, reader and preview

#### Scenario: A backlink follows a quoted or underlined heading
- **WHEN** a quoted or underlined heading precedes a wiki link
- **THEN** the backlink shows that section and the original source line, ignoring board columns and code examples

### Requirement: Consistent visible names and display math
Copper SHALL resolve headings by generated ID before visible name and exclude display equations from section numbering and attribution.

#### Scenario: A linked heading precedes a plain duplicate
- **WHEN** a link names Budget and both headings display Budget
- **THEN** the editor, outline, previews and reader select the first occurrence and budget-1 selects the second

#### Scenario: Divider after an equation
- **WHEN** a display equation is followed immediately by a horizontal rule
- **THEN** the equation consumes no section ID and subsequent citations retain the preceding section

### Requirement: Distinguish citations on a line
Copper SHALL count and identify each indexed wiki link separately.

#### Scenario: Two identical references
- **WHEN** a short line cites the same heading twice
- **THEN** the outline shows two references and opening the second selects the second link in the editor

### Requirement: Preserve long citations
Copper SHALL retain the complete citation for navigation independently of preview length.

#### Scenario: Repeated long aliases
- **WHEN** two identical links on a line extend beyond their previews
- **THEN** previews stay bounded and opening the second selects that entire link in the editor

### Requirement: Prefer exact Vault paths
Copper SHALL prefer an exact Vault path over a nested suffix for wiki links.

#### Scenario: A nested path sorts first
- **WHEN** Plan.md and A/Plan.md exist, or Work/Plan.md and A/Work/Plan.md exist
- **THEN** navigation, previews, reference counts and reviewed renames for Plan or Work/Plan use the exact path

### Requirement: Case-sensitive wiki destinations
Copper SHALL prefer the written casing within each path priority before falling back to case-insensitive lookup.

#### Scenario: Two files differ only in case
- **WHEN** a Vault contains Work/Plan.md and Work/plan.md with separate wiki citations
- **THEN** each citation opens and counts against its own note, renaming either updates only its references and Undo restores the original links

#### Scenario: No matching spelling
- **WHEN** only Work/Plan.md exists and a link names work/plan
- **THEN** the link still resolves to Work/Plan.md

### Requirement: Embedded notes

A line with only `![[Note]]`, `![[Note#Heading]]` or `![[Note#^id]]` SHALL show that note, section or paragraph in reading mode and live preview, with a link to its source, and SHALL follow changes of the source.

#### Scenario: Source changes

- **WHEN** the source note is saved
- **THEN** the embed shows the new text

#### Scenario: Notes that embed each other

- **WHEN** two notes embed each other
- **THEN** the second level shows a link and nothing repeats without end

#### Scenario: Missing part

- **WHEN** the note or section does not exist
- **THEN** the embed says what is missing and the text of the note stays

#### Scenario: Source deleted or created

- **WHEN** the source note is deleted, or a missing one is created
- **THEN** the embed says that it is missing, or shows the new text

#### Scenario: Link to a file that is not a note

- **WHEN** the user follows `[[report.pdf]]` or `[[report.pdf#page=3]]` and the Vault has that file
- **THEN** the file opens, at the page if the link names one

#### Scenario: Note with a name like that of another file

- **WHEN** a note is called "Node.js" and the Vault has no other file with that name
- **THEN** links and embeds lead to the note and follow it when it gets another name

### Requirement: Links to paragraphs

Typing two opening round brackets SHALL offer paragraphs of the Vault by their text. Choosing one SHALL insert a link to it and add a block id to that paragraph when it has none.

#### Scenario: Paragraph without an id

- **WHEN** the user chooses a paragraph without an id
- **THEN** only that line gains an id and the link opens at it

#### Scenario: To-do with an id

- **WHEN** a to-do with an id gets a due date or a priority
- **THEN** its id stays at the end of the line and links still open it

#### Scenario: Paragraph changed meanwhile

- **WHEN** the paragraph changed on disk since it was listed
- **THEN** nothing is written and the user is told

### Requirement: Properties page

Copper SHALL list all property names in the Vault with their number of notes and their values, and SHALL open the notes with a value.

#### Scenario: Open a value

- **WHEN** the user chooses the value planning of status
- **THEN** the notes with that value are shown

### Requirement: Rename a property

Renaming a property SHALL show how many notes change, change its name in each note without other changes, report notes that failed, and offer undo.

#### Scenario: Name taken in a note

- **WHEN** a note already has the new name
- **THEN** that note is not changed and is reported

#### Scenario: Note changed meanwhile

- **WHEN** a note changes on disk during the rename
- **THEN** that note is not overwritten and is reported

#### Scenario: Saved views

- **WHEN** a saved view groups, sorts, filters or shows the renamed property
- **THEN** it uses the new name, and undo gives it the old one back

### Requirement: Links to missing notes

The properties pane SHALL list links to notes that do not exist and SHALL create such a note on request.

#### Scenario: Create the note

- **WHEN** the user clicks a link to a missing note in the pane
- **THEN** Copper creates the note with that name and opens it

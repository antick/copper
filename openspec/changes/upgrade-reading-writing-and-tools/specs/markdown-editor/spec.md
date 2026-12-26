# Markdown editor

## ADDED Requirements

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

### Requirement: Edit tables in place

The user SHALL be able to edit a table cell without showing the Markdown, move between cells with Tab, Shift+Tab, Enter and the arrow keys, add and delete rows and columns, and align a column. Every structure change SHALL be one undo step.

#### Scenario: Type in a cell

- **WHEN** the user clicks a cell and types a vertical bar
- **THEN** the table keeps its columns and the bar is saved escaped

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


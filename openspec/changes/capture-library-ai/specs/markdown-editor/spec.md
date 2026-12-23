# Spec Delta

## ADDED Requirements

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
nested items, a heading section, or a top-level paragraph, fenced code block, table, quote or
thematic break. Frontmatter never moves and nothing moves above it.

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

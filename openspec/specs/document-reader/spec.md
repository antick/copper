# Document reader

## Purpose

Read standalone files and Vault notes with the same navigation and export controls.

## Requirements

### Requirement: Standalone files
Copper SHALL open Markdown without initializing a Vault and protect external edits.

#### Scenario: Another editor saves
- **WHEN** a file changes during a local edit
- **THEN** Copper refuses stale saves and retains the draft

#### Scenario: Second launch
- **WHEN** another Markdown file opens
- **THEN** the viewer offers both documents in tabs without changing the workspace

### Requirement: Reading tools
Copper SHALL provide rendered Markdown, heading navigation, reading preferences, statistics and sharing for standalone and Vault documents.

#### Scenario: Read a note
- **WHEN** the reader jumps to a heading and exports a document
- **THEN** the original file remains unchanged

### Requirement: Find folded text
Reader Find SHALL search folded passages.

#### Scenario: A match inside nested folds
- **WHEN** the only matching passage is inside a folded child and parent
- **THEN** Find reveals the passage and leaves unrelated sections folded

### Requirement: Note syntax in reading mode

Reading mode SHALL show wiki links as links with their label, highlighted text as a highlight, sized image embeds as images, and the tags kbd, sub, sup, br and mark. It SHALL hide comments between double percent signs and block ids. Other HTML SHALL stay text.

#### Scenario: Follow a wiki link

- **WHEN** a note contains `[[Alfama guide|the guide]]` and the reader chooses it
- **THEN** the link reads `the guide` and opens the note

#### Scenario: Syntax in code

- **WHEN** the same syntax is in inline or fenced code
- **THEN** it is shown as written

#### Scenario: Unsafe HTML

- **WHEN** a note contains a script or a tag with attributes
- **THEN** it is shown as text and does nothing

#### Scenario: Hidden comment

- **WHEN** a note contains a comment between double percent signs
- **THEN** the comment is not shown, found or exported

### Requirement: Outside changes while reading

When a file changes outside Copper, reading mode SHALL keep the section being read, tint the changed blocks for a short time, and show a single group of changes that is off screen. With reduced motion the tint SHALL not animate.

#### Scenario: Text added above

- **WHEN** another program adds a paragraph above the section being read
- **THEN** the same section stays at the same place on screen

#### Scenario: Change off screen

- **WHEN** one paragraph changes above or below the visible part
- **THEN** the view moves to it and tints it

#### Scenario: Change in view or scattered

- **WHEN** the change is visible, or several distant blocks changed
- **THEN** the view does not move

### Requirement: Find with all matches

Find in reading mode SHALL mark all matches, show the current match and the count, and go to the next and previous match, ignoring case and accents. It SHALL move the view only when the match is off screen.

#### Scenario: Step through matches

- **WHEN** the reader types a word with 12 matches and presses Enter three times
- **THEN** the count reads 3 of 12 and Shift+Enter goes back

#### Scenario: No matches

- **WHEN** nothing matches
- **THEN** the count says so and the view stays

#### Scenario: Hidden diagram code

- **WHEN** a word is also in the code of a drawn diagram
- **THEN** that match counts only while the code is shown

### Requirement: Diagrams and code

Diagrams SHALL use the colors of the theme, explain a mistake above their source, and offer copying the source and switching to it. Code blocks SHALL offer line numbers as a preference that copying leaves out.

#### Scenario: Dark theme

- **WHEN** a diagram is shown in a dark theme
- **THEN** its shapes, lines and text use that theme and change with it

#### Scenario: Mistake in a diagram

- **WHEN** a diagram cannot be drawn
- **THEN** its source stays visible with the reason above it

### Requirement: Images and wide content

Reading mode SHALL offer copying a picture, and SHALL fade the edge of tables, code and diagrams that can be scrolled sideways.

#### Scenario: Copy a picture

- **WHEN** the reader chooses Copy on a Vault image
- **THEN** the picture is on the clipboard

### Requirement: Text size and headings by keyboard

Reading mode SHALL change only the text size with Ctrl or Command and plus, minus or zero and show the size, and SHALL go to the previous or next heading with the arrow keys in the outline.

#### Scenario: Zoom the text

- **WHEN** the reader presses Ctrl and plus
- **THEN** the text grows, the controls stay the same and the new size shows for a moment

### Requirement: Properties in single files

A file opened outside a Vault SHALL show its properties in a section that can be collapsed, and SHALL remember that choice.

#### Scenario: File with properties

- **WHEN** a file with a title and tags opens
- **THEN** both are listed above the text

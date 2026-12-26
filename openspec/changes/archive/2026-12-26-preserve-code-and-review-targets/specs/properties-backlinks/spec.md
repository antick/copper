## ADDED Requirements

### Requirement: Literal code and rendered labels
Copper SHALL exclude indented code and respect escaped backticks when indexing and rewriting links. Editor heading IDs SHALL use visible labels for emphasis and links.

#### Scenario: Literal examples
- **WHEN** a genuine link appears beside an escaped backtick, an inline example or an indented code block
- **THEN** only the genuine link contributes a backlink and follows a rename

#### Scenario: Formatted duplicate
- **WHEN** repeated headings use emphasis or Markdown links
- **THEN** copied IDs select the same occurrence in the editor, outline and reader

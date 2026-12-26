## ADDED Requirements

### Requirement: Preserve Markdown link targets
Copper SHALL respect Markdown block boundaries for inline code and resolve copied heading IDs consistently in the editor and outline.

#### Scenario: Separate paragraphs
- **WHEN** unmatched backticks in different paragraphs surround a genuine link
- **THEN** indexing and reviewed renames include the link while ignoring links inside multiline code spans

#### Scenario: Repeated heading
- **WHEN** a link addresses the second occurrence of a heading by its generated ID
- **THEN** the editor navigates to that occurrence and the outline counts the reference there

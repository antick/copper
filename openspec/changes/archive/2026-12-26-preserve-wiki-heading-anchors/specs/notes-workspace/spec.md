## ADDED Requirements

### Requirement: Preserve wiki heading destinations
Copper SHALL preserve the reader's local heading targets when exporting wiki links as display text.

#### Scenario: Aliases and folder paths share display names with other headings
- **WHEN** a note containing wiki headings followed by plain headings with the same displayed names is exported
- **THEN** HTML and PDF links target the original occurrences within their own article and headings show short names

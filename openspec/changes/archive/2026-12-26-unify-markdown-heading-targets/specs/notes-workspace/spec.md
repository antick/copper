## ADDED Requirements

### Requirement: Markdown section lookup across the full note
Copper SHALL count quoted and Setext headings when resolving duplicate section IDs and locate a requested section before limiting the preview excerpt.

#### Scenario: Duplicate after another heading style
- **WHEN** a quoted or underlined Budget heading precedes a Budget section
- **THEN** budget-1 selects the later section in the editor and reader

#### Scenario: Late section preview
- **WHEN** budget-1 occurs beyond the first 9600 characters
- **THEN** its preview shows the later section and retains the note title

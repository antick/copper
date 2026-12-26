## ADDED Requirements

### Requirement: Consistent visible names and display math
Copper SHALL resolve headings by generated ID before visible name and exclude display equations from section numbering and attribution.

#### Scenario: A linked heading precedes a plain duplicate
- **WHEN** a link names Budget and both headings display Budget
- **THEN** the editor, outline, previews and reader select the first occurrence and budget-1 selects the second

#### Scenario: Divider after an equation
- **WHEN** a display equation is followed immediately by a horizontal rule
- **THEN** the equation consumes no section ID and subsequent citations retain the preceding section

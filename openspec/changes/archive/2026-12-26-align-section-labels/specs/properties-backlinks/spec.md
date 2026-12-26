## ADDED Requirements

### Requirement: Emoji heading navigation and backlink sections
Copper SHALL resolve copied section IDs using expanded emoji and identify backlink source sections from Markdown heading blocks.

#### Scenario: Emoji in a repeated heading
- **WHEN** Budget:rocket: precedes Budget
- **THEN** budget-1 targets the second section in the editor, reader and preview

#### Scenario: A backlink follows a quoted or underlined heading
- **WHEN** a quoted or underlined heading precedes a wiki link
- **THEN** the backlink shows that section and the original source line, ignoring board columns and code examples

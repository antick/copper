## ADDED Requirements

### Requirement: Links in table cells and reference headings
Copper SHALL exclude inline code in Markdown table cells from indexing and renames and use the document’s reference definitions for heading IDs.

#### Scenario: Table with code and a genuine reference
- **WHEN** a Markdown table contains code examples and real links in neighboring cells
- **THEN** only the real links contribute backlinks and follow renames, preserving escaped pipes and original line endings

#### Scenario: A heading uses a reference definition
- **WHEN** a reference-style link in a heading resolves to the same visible label as a later heading
- **THEN** reader links, editor navigation and outline counts use the same IDs for both occurrences

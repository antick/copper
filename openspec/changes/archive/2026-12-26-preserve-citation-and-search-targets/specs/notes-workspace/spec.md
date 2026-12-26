## ADDED Requirements

### Requirement: Ignore punctuation in fallback terms
Copper SHALL use the indexed search terms when falling back from a phrase.

#### Scenario: A list before a matching term
- **WHEN** the query is missing - budget and only Budget and a list marker occur
- **THEN** the preview, editor and reader locate Budget

## ADDED Requirements

### Requirement: Reader search destinations
Reading mode SHALL reveal the matched table cell or display equation when opening a Vault search result.

#### Scenario: Competing table cells
- **WHEN** Budget precedes Budget plan in the same row and the query is budget plan
- **THEN** Copper reveals Budget plan before considering partial matches

#### Scenario: Hidden equation label
- **WHEN** a search matches the label of a display equation in a folded section
- **THEN** Copper expands the section and scrolls to that equation

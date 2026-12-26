## ADDED Requirements

### Requirement: Labelled wiki links in table source
Copper SHALL exclude the escaped alias separator from wiki destinations in Markdown table source.

#### Scenario: Preview a note or repeated heading
- **WHEN** a table contains `[[Plan\|costs]]` or `[[Plan#budget-1\|costs]]`
- **THEN** clicking, pinning and opening to the side target Plan or its second Budget heading respectively

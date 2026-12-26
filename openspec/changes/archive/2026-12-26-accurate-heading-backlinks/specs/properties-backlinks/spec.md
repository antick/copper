## ADDED Requirements

### Requirement: Accurate heading references
Backlinks SHALL exclude wiki examples in code and prefer the resolved destination over filename matches.

#### Scenario: Literal links
- **WHEN** a note mixes fenced or inline examples with a genuine wiki link
- **THEN** only the genuine link contributes a reference and its excerpt retains the original text

#### Scenario: Duplicate names
- **WHEN** two notes have the same filename and heading
- **THEN** a resolved reference appears only on its destination and follows resolution changes after removal

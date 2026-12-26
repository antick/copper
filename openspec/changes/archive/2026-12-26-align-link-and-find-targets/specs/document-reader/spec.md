## ADDED Requirements

### Requirement: Find folded text
Reader Find SHALL search folded passages.

#### Scenario: A match inside nested folds
- **WHEN** the only matching passage is inside a folded child and parent
- **THEN** Find reveals the passage and leaves unrelated sections folded

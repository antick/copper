## ADDED Requirements

### Requirement: Partial annotation recovery
Copper SHALL isolate unreadable records while listing other notes for review.

#### Scenario: Damaged annotation
- **WHEN** one other note has invalid saved annotations
- **THEN** Copper names the unreadable note and keeps valid notes available for explicit selection

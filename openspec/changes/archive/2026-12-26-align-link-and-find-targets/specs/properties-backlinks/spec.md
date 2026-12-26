## ADDED Requirements

### Requirement: Prefer exact Vault paths
Copper SHALL prefer an exact Vault path over a nested suffix for wiki links.

#### Scenario: A nested path sorts first
- **WHEN** Plan.md and A/Plan.md exist, or Work/Plan.md and A/Work/Plan.md exist
- **THEN** navigation, previews, reference counts and reviewed renames for Plan or Work/Plan use the exact path

## ADDED Requirements

### Requirement: Arrange Today

The user SHALL be able to hide and reorder the sections of Today with the pointer and the keyboard. The choice SHALL be kept for the Vault.

#### Scenario: Hide a section

- **WHEN** the user hides Recent notes
- **THEN** it stays hidden after a restart and can be shown again

### Requirement: Work that needs the user on Today

Today SHALL show issues planned for today or before, notes to review, projects to review and what waits on the user, each only when it has something to show. An issue that is due or waits on the user SHALL NOT show under Planned too. Habits SHALL always have a section, because habits are added there.

#### Scenario: Nothing to review

- **WHEN** no note is due for review
- **THEN** Today has no empty section for it

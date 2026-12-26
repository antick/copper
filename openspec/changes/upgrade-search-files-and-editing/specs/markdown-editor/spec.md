## ADDED Requirements

### Requirement: Several cursors

The editor SHALL accept several cursors and selections, added with Alt and a click, above or below with the keyboard, or at the next match of a word. The status bar SHALL show how many there are, and Escape SHALL leave one.

#### Scenario: Type in two places

- **WHEN** the user types with two cursors
- **THEN** the text appears at both, and one undo removes it from both

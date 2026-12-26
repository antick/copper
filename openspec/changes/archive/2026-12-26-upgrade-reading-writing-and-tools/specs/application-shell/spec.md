# Application shell

## ADDED Requirements

### Requirement: What is new

After an update Copper SHALL show the main changes of the new version once, in a card that does not block work, and SHALL offer the same text in Settings.

#### Scenario: First start after an update

- **WHEN** a newer version starts for the first time
- **THEN** the card is shown and does not return after it is closed

#### Scenario: New installation

- **WHEN** Copper starts for the first time
- **THEN** the card is not shown


# Spec Delta

## ADDED Requirements

### Requirement: Library and Assistant settings

The system SHALL expose Library and Assistant settings sections with validated values for
the library folder and assistant provider.

#### Scenario: Change the library folder

- **WHEN** the user sets a new library folder name
- **THEN** new items are written there and existing items stay where they are

#### Scenario: Invalid folder name

- **WHEN** the user enters a path that leaves the Vault
- **THEN** the main process rejects it and settings keep the previous value

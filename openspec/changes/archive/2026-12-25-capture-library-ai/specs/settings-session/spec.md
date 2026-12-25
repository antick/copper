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

#### Scenario: Folder in Archive

- **WHEN** the user sets the library folder or a recap's folder to Archive or a folder inside it
- **THEN** Copper says that Archive is reserved, keeps the previous value, and copies or sends nothing

### Requirement: Templates and hidden folder settings

The system SHALL keep the templates folder and the hidden folders in Settings, Files & Links, and
reject folder paths outside the Vault.

#### Scenario: Invalid folder

- **WHEN** the user enters `../notes`
- **THEN** the setting is not saved and the reason is shown

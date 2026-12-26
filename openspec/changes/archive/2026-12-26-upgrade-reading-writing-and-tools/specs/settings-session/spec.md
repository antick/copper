# Settings and session

## ADDED Requirements

### Requirement: Accent color

Settings SHALL let the user choose an accent color for all themes or keep the color of the theme. Copper SHALL keep text in and on that color readable.

#### Scenario: Very light color

- **WHEN** the user picks a pale yellow in a light theme
- **THEN** links and buttons use a darker shade with enough contrast

#### Scenario: Back to the theme

- **WHEN** the user chooses the default
- **THEN** every theme uses its own accent

### Requirement: Currency rates

Currency conversion SHALL be off by default. When it is on, Copper SHALL download public daily rates and send no text from notes.

#### Scenario: Offline

- **WHEN** there is no network
- **THEN** the last saved rates are used with their date


# Journal

## ADDED Requirements

### Requirement: Month calendar

The system SHALL let the user switch the Journal sidebar between the activity grid and a month
calendar that marks days with entries. Choosing a day SHALL show its entries. The choice SHALL be
stored in the Vault session.

#### Scenario: Open a day

- **WHEN** the user chooses December 24 in the calendar
- **THEN** the timeline shows only the entries of that day and Back returns to the previous view

#### Scenario: Keyboard

- **WHEN** a day has focus and the user presses an arrow key or Page Up
- **THEN** focus moves by a day, a week or a month

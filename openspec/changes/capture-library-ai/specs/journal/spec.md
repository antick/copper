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

### Requirement: Formatting while writing

The system SHALL show formatting, images and link suggestions while the user writes or edits a Journal
entry. Pasted images SHALL be saved in the attachments folder and pasted formatted text SHALL become
Markdown. Entries SHALL show images from the Vault. Web images SHALL NOT be loaded.

#### Scenario: Paste a picture

- **WHEN** the user pastes an image and saves the entry
- **THEN** the timeline shows the image in the entry

#### Scenario: Save with the keyboard

- **WHEN** the user presses Ctrl+Enter or Command+Enter
- **THEN** the entry is saved without an extra line

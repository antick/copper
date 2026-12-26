## ADDED Requirements

### Requirement: Draw a note as a board

The system SHALL let the assistant turn the open note into boxes and arrows, and SHALL make the board
only after the user asks for it.

#### Scenario: Make the board

- **WHEN** the assistant has listed the boxes and the user chooses Create board
- **THEN** a new board with those boxes and arrows is saved beside the note and can be opened

#### Scenario: Answer that can't be used

- **WHEN** the model's answer is not a valid list of boxes and arrows
- **THEN** Copper says so, offers another try and makes no file

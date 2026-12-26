## ADDED Requirements

### Requirement: Board from an outline

The system SHALL make a new board from the nested list in the open note. Each item SHALL become a card
with an arrow from its parent, laid out without overlaps.

#### Scenario: Nested list

- **WHEN** the user chooses New board from outline in a note with a nested list
- **THEN** a board opens beside the note's other files, and the note does not change

#### Scenario: No list

- **WHEN** the note has no list
- **THEN** Copper says so and makes no file

#### Scenario: Large outline

- **WHEN** the outline has more items than a board from an outline can have
- **THEN** Copper says so and makes no file

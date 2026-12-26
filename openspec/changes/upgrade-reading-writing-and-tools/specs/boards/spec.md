# Boards

## ADDED Requirements

### Requirement: Copy, paste and duplicate

The user SHALL be able to copy, cut, paste and duplicate cards with the arrows between them, in one board and between boards, as one undo step.

#### Scenario: Copy two connected cards

- **WHEN** two cards with an arrow are pasted
- **THEN** both copies have ids of their own and an arrow between them

#### Scenario: Text from another app

- **WHEN** plain text is pasted on a board
- **THEN** it becomes a text card

### Requirement: Snap and align

Boards SHALL offer snapping to the grid and SHALL show guides when a moved card lines up with another.

#### Scenario: Off by choice

- **WHEN** the user turns snapping off
- **THEN** cards move freely and the choice is kept

### Requirement: Board as a picture

The user SHALL be able to export a board as PNG or SVG and copy it as an image, with all cards and without controls.

#### Scenario: Large board

- **WHEN** part of the board is off screen
- **THEN** the picture still shows all cards

#### Scenario: Cancel

- **WHEN** the user cancels the save dialog
- **THEN** no file is written and the board stays the same

### Requirement: Mind map keys

With one card selected, Tab SHALL add a connected card and Shift+Enter SHALL add a card beside it with the same parent. The new card SHALL be ready for typing.

#### Scenario: Build a branch

- **WHEN** the user selects a card, presses Tab, types and presses Escape
- **THEN** a connected card with that text exists and is selected

#### Scenario: Leave the board

- **WHEN** no card is selected and the user presses Tab
- **THEN** focus moves to the next control


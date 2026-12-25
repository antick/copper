## MODIFIED Requirements

### Requirement: Quick capture

The system SHALL offer a small window that saves a Journal entry, a note or an issue without opening
the main window. It SHALL open from the shortcut in Settings, the command palette and `copper --capture`.

#### Scenario: Capture from another app

- **WHEN** the user opens the capture window, writes text and saves it
- **THEN** it is added as a Journal entry, unless another kind was chosen, to the Vault on screen or
  the last one used, and the window closes

#### Scenario: Copper is not running

- **WHEN** the user runs `copper --capture` while Copper is closed
- **THEN** only the capture window opens, and Copper quits after it closes

#### Scenario: Closed without saving

- **WHEN** the user presses Escape or closes the window with unsaved text
- **THEN** the text is there the next time the window opens for that Vault

#### Scenario: Entry can't be saved

- **WHEN** saving fails
- **THEN** the window stays open with the text and the reason

#### Scenario: No Vault yet

- **WHEN** no Vault was ever opened
- **THEN** the window says so and offers to open Copper

#### Scenario: Limited access

- **WHEN** the capture window asks for another Vault or for a command that it does not need
- **THEN** the main process refuses

#### Scenario: Save as a note

- **WHEN** the user picks Note
- **THEN** a new note named after the first line is created in the Inbox folder, or at the top of the
  Vault without one, and an existing note never changes

#### Scenario: Save as an issue

- **WHEN** the user picks Issue
- **THEN** the first line becomes the title, with typed shortcuts read from it, and the rest the
  description

#### Scenario: Next capture

- **WHEN** the window opens again
- **THEN** it saves the same kind as the last time

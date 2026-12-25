# Journal

## ADDED Requirements

### Requirement: Quick capture

The system SHALL offer a small window that saves a Journal entry without opening the main window. It
SHALL open from the shortcut in Settings, the command palette and `copper --capture`.

#### Scenario: Capture from another app

- **WHEN** the user opens the capture window, writes text and saves it
- **THEN** a Journal entry is added to the Vault on screen, or to the last one used, and the window
  closes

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

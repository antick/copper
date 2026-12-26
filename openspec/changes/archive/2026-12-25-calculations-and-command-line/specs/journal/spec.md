## ADDED Requirements

### Requirement: Copied text in Quick capture

The system SHALL let the user add the copied text to a capture. Filling it in at the start SHALL be
off by default.

#### Scenario: Add copied text

- **WHEN** the user chooses Add copied text
- **THEN** the text on the clipboard is added at the cursor

#### Scenario: Start with copied text

- **WHEN** the setting is on, there is no unsaved text and the capture window opens
- **THEN** the copied text is filled in and selected, so typing replaces it

#### Scenario: Text that was already used

- **WHEN** the window opens again and the clipboard has not changed since that text was offered
- **THEN** the window starts empty

#### Scenario: Private text

- **WHEN** the window closes without a change to the filled-in text, or a password manager marked the
  text as hidden
- **THEN** the text is not kept, and hidden text is not filled in

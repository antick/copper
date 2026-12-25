# Settings and session

## ADDED Requirements

### Requirement: Capture shortcut setting

The system SHALL let the user record, change and turn off the global capture shortcut. It SHALL be off
at first and SHALL need Ctrl, Alt, Command or Super, or a function key.

#### Scenario: Shortcut refused

- **WHEN** another app has the shortcut or the desktop does not allow it
- **THEN** Settings say that it is not available

#### Scenario: Desktop binds its own keys

- **WHEN** the user opens the setting
- **THEN** it shows the command that opens the capture window, ready to copy

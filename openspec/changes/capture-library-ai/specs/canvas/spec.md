# Spec Delta

## Purpose

Gives users an experimental visual board to arrange notes, library items and text cards, stored as
an open JSON Canvas file in the Vault.

## ADDED Requirements

### Requirement: Canvas files

The system SHALL store each canvas as a `.canvas` file in the Vault using the JSON Canvas 1.0 format
and SHALL list canvas files in the file tree.

#### Scenario: Create a canvas

- **WHEN** the user chooses New canvas
- **THEN** Copper writes an empty, valid JSON Canvas file and opens it in a canvas tab

#### Scenario: Invalid file

- **WHEN** a `.canvas` file cannot be parsed
- **THEN** Copper shows the error, opens nothing for editing and never overwrites the file

### Requirement: Canvas cards and edges

The system SHALL let the user add text cards, note cards, library item cards and link cards, move
and resize them, and connect them with labelled edges.

#### Scenario: Add a note card

- **WHEN** the user drops a note from the file tree onto the canvas
- **THEN** a file card referencing the note's Vault path appears and opening it opens the note

#### Scenario: Referenced file renamed

- **WHEN** a note on a canvas is renamed through Copper
- **THEN** the canvas file is updated to the new path

### Requirement: Canvas saves

The system SHALL save canvas changes with the same debounced, revision-checked save used for notes.

#### Scenario: External change

- **WHEN** the canvas file changes on disk while the user edits it
- **THEN** Copper keeps the user's draft and reports the conflict instead of overwriting

### Requirement: Experimental flag

The system SHALL hide canvas creation behind an Experimental setting that is off by default, while
still opening existing `.canvas` files read-only when the setting is off.

#### Scenario: Setting off

- **WHEN** the experimental setting is off and the user opens a `.canvas` file
- **THEN** Copper shows it read-only with a prompt to enable editing

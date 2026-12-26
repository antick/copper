# link-map Specification

## Purpose
Lets the user see and follow the links between notes, around the open note or in the whole Vault.

## Requirements

### Requirement: Map around a note

Copper SHALL show the open note in the middle with the notes it links to and the notes that link to it. Choosing one SHALL put it in the middle, and choosing the middle SHALL open it.

#### Scenario: Follow a link

- **WHEN** the user chooses a linked note on the map
- **THEN** it moves to the middle with its own links

#### Scenario: No links

- **WHEN** the note has no links
- **THEN** the map says so

### Requirement: Map of the Vault

Copper SHALL show all visible notes and boards with their links, with pan, zoom, search and filters for notes without links and boards. Hidden folders, templates and archived notes SHALL be left out.

#### Scenario: Find a note

- **WHEN** the user types a name
- **THEN** matching notes stand out and the others fade

#### Scenario: Notes without links

- **WHEN** the user turns that filter off
- **THEN** only connected notes remain

### Requirement: Map without a pointer

The same notes SHALL be reachable as a list with the keyboard and a screen reader, and motion SHALL stop when the system asks for less motion.

#### Scenario: Keyboard

- **WHEN** the user moves through the list and presses Enter
- **THEN** that note opens

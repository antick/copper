# vault-import Specification

## Purpose
Help the user move into Copper with a Vault that another notes app made, without changing its files.

## Requirements

### Requirement: Vault check

The user SHALL be able to check a Vault. The check SHALL name files that Copper cannot open, notes in another encoding, names that differ only in capital letters, links without a note, and syntax of add-ons that Copper shows as text. The check SHALL NOT change a file.

#### Scenario: Nothing to report

- **WHEN** every file works
- **THEN** the check says so

#### Scenario: Open a note from the check

- **WHEN** the user chooses a note in a finding
- **THEN** the note opens

### Requirement: Settings of another app

When a Vault has settings from another notes app, Copper SHALL say so once and SHALL offer to bring over the folders for attachments, templates and daily notes, the name of daily notes, editor settings and bookmarks. The user SHALL see each value and choose. Values that do not fit SHALL be left out, and paths SHALL NOT lead out of the Vault.

#### Scenario: Choose

- **WHEN** the user clears one of the offered settings and confirms
- **THEN** the others are used and that one stays as it was

#### Scenario: Damaged settings

- **WHEN** a settings file of the other app cannot be read
- **THEN** the check still works without it

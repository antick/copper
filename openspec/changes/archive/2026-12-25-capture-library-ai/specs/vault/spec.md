# Spec Delta

## ADDED Requirements

### Requirement: PDF, board and sketch files in the tree

The system SHALL list PDF, `.canvas` and `.excalidraw` files in the Vault tree as openable items alongside
Markdown, text, code, data and image files.

#### Scenario: PDF in a folder

- **WHEN** a Vault folder contains `manual.pdf`
- **THEN** the tree shows it with a PDF icon and opening it starts the PDF reader

#### Scenario: Other binary files stay hidden

- **WHEN** a folder contains an unsupported binary file such as `archive.zip`
- **THEN** the tree continues to hide it

### Requirement: Links follow renames

The system SHALL update wiki links and Markdown links in every note, Journal entries and task files
included, when a file or folder is renamed through Copper, and the relative links of notes that
moved. Headings and link text SHALL stay the same. Links in code SHALL stay as they are. The system
SHALL say how many notes changed and offer Undo.

#### Scenario: Rename a linked note

- **WHEN** `Food.md` is renamed to `Places.md` and another note has `[[Food#Bakeries|bread]]`
- **THEN** that link becomes `[[Places#Bakeries|bread]]`

#### Scenario: New name already in use

- **WHEN** a note is renamed to the name of a note in another folder
- **THEN** links to both notes use their Vault paths and still lead to the same notes as before

#### Scenario: Undo

- **WHEN** the user chooses Undo in the message
- **THEN** the file has its old name and the links lead to it again

#### Scenario: A note can't be changed

- **WHEN** one linking note can't be written
- **THEN** the rename and the other links still go through and the message counts the failure

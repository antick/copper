# Spec Delta

## ADDED Requirements

### Requirement: Folder counts

The system SHALL show the number of notes in each file-tree folder, including nested folders, and
SHALL update the count when files are added, moved or removed.

#### Scenario: Add a note

- **WHEN** the user creates a note in a folder
- **THEN** that folder's count and each ancestor's count increase by one

### Requirement: Saved searches

The system SHALL let the user save a Vault search query as a named list in the sidebar that shows
its matching notes and count, ordered and pinned per Vault in session state. Pinned lists SHALL
also appear in the Pinned section. With the note list shown, opening a list SHALL show its results
in the note list; otherwise it SHALL open Vault search with the saved query.

#### Scenario: Save a search

- **WHEN** the user runs a Vault search and chooses Save as list
- **THEN** a list with that name appears in the sidebar and opening it shows current results

#### Scenario: Pin and reorder

- **WHEN** the user pins a saved search or drags it to a new place
- **THEN** the list appears in Pinned or keeps its new order after the Vault is reopened

#### Scenario: Folder counts include files

- **WHEN** a folder holds a note, a PDF and a board
- **THEN** its count is 3 and images or code files are not counted

#### Scenario: Very many results

- **WHEN** a saved query has more matches than a search returns
- **THEN** its count shows the limit with a plus sign

#### Scenario: Results change

- **WHEN** a note starts matching the saved query
- **THEN** it appears in the list after indexing without the user editing the list

#### Scenario: Delete a list

- **WHEN** the user deletes a saved search
- **THEN** only the list is removed and no notes change

### Requirement: PDFs in the note list

The system SHALL list PDF files with the notes of the selected folder in the note list, titled by
file name, sorted with notes and opening in the PDF reader.

#### Scenario: Folder with a PDF

- **WHEN** the user selects a folder that contains `paper.pdf` and `paper.md`
- **THEN** the note list shows both rows, `paper.pdf` and `paper`, and the PDF row has no Archive
  action

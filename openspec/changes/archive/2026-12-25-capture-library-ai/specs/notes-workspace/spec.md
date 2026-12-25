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

### Requirement: Table and board views

The system SHALL show a saved search as a list, a table or a board. A view SHALL support filters on
properties, tags, folder and modified day that all have to match, sorting by a table column, chosen
columns and board columns by one property. A view can cover every note without a search. Views SHALL
be stored in the Vault session and never in Markdown.

#### Scenario: Move a card

- **WHEN** the user drags a card from `draft` to `active`, or chooses it in the card's Move menu
- **THEN** only the `status` property of that note changes

#### Scenario: Open a note from a view

- **WHEN** the user opens a note from a table
- **THEN** the editor shows it and one click brings the view back

#### Scenario: New note in a view

- **WHEN** the user creates a note in a view filtered to a folder and a status
- **THEN** the note is created in that folder with that status

### Requirement: Folder looks and path

The system SHALL let the user give a folder an icon and color, stored in the Vault session, and SHALL
show a note's folders above its title. In the note-list layout a folder there opens its notes.

#### Scenario: Rename a styled folder

- **WHEN** a folder with an icon is renamed in Copper
- **THEN** it keeps its icon and color

### Requirement: Hidden folders

The system SHALL leave folders the user hides out of the file tree, note lists, search and link
suggestions without moving or changing files. Links to notes in them SHALL still open.

#### Scenario: Show again

- **WHEN** the user removes a folder from the hidden folders in Settings
- **THEN** its notes are listed and found again

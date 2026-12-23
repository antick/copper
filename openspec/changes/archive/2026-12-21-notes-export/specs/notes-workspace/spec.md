# Spec Delta

## ADDED Requirements

### Requirement: Note export

The system SHALL let the user export the active Markdown note as a standalone PDF or HTML
document from the note's file actions menu and the command palette, without entering reading
mode and without changing the note file.

#### Scenario: Export a note as PDF

- **WHEN** the user chooses Export as PDF for an open note and confirms the save dialog
- **THEN** Copper writes a PDF named after the note by default that contains the note title and
  rendered content, and reports that the export was saved

#### Scenario: Export a note as HTML

- **WHEN** the user chooses Export as HTML for a note that shows a Vault image
- **THEN** the saved HTML file contains the rendered note with the image embedded, opens
  without Copper or network access to the Vault, and contains no scripts

#### Scenario: Unsaved edits are exported

- **WHEN** the note has edits that are not saved yet
- **THEN** Copper flushes them before exporting, and exports the recovery draft if the save
  fails, so the export matches what the editor shows

#### Scenario: Properties are not exported

- **WHEN** the note starts with YAML front matter
- **THEN** the exported document omits the front matter

#### Scenario: Cancel or fail

- **WHEN** the user cancels the save dialog, or writing the file fails
- **THEN** the note is unchanged, no partial file is reported as saved, and Copper shows that
  the export was canceled or failed

#### Scenario: Isolated PDF rendering

- **WHEN** Copper renders a PDF
- **THEN** the content is rendered in a hidden window that runs no scripts, cannot navigate or
  open windows, and can load only the export document and embedded or `https:` images

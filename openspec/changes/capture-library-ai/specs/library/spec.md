# Spec Delta

## Purpose

Lets users collect PDFs and web pages in their Vault, read them inside Copper, and keep notes and
highlights for each item as plain Markdown they own.

## ADDED Requirements

### Requirement: Library items

The system SHALL treat a PDF file or a clipped web page in the Vault as a library item with exactly
one companion Markdown note that records the item's source in frontmatter.

#### Scenario: Add a PDF

- **WHEN** the user chooses Add to library and picks a PDF outside the Vault
- **THEN** Copper copies the PDF into the configured library folder, creates a companion note with
  `type: library-item`, `source` and `added` frontmatter, and opens the PDF in a reader tab

#### Scenario: Name collision

- **WHEN** a file with the same name already exists in the library folder
- **THEN** Copper adds a numeric suffix to the new PDF and its note and never overwrites the
  existing files

#### Scenario: PDF already in the Vault

- **WHEN** the user opens a PDF that is already in the Vault and has no companion note
- **THEN** Copper offers to create the companion note without moving or copying the PDF

#### Scenario: Companion note found again

- **WHEN** the PDF or its note is renamed or moved inside the Vault
- **THEN** Copper finds the companion note through its `source` frontmatter after reindexing

### Requirement: Library inbox

The system SHALL place new library items in a configurable inbox folder until the user moves them.

#### Scenario: Default inbox

- **WHEN** the user adds an item and has not changed library settings
- **THEN** the PDF and note are written under `Library/Inbox/` in the Vault

### Requirement: PDF reader

The system SHALL open PDF files from the Vault in a reader tab with page navigation, zoom, text
selection and in-document search, without modifying the PDF file.

#### Scenario: Open a PDF

- **WHEN** the user opens a PDF from the file tree, search or a link in a note
- **THEN** a reader tab shows the document and remembers the last page per file across restarts

#### Scenario: Unreadable PDF

- **WHEN** the PDF is encrypted, damaged or removed while open
- **THEN** the reader shows the reason and offers to open the file in the system viewer, and
  Copper keeps running

#### Scenario: Reader beside the note

- **WHEN** the user opens the companion note from the reader
- **THEN** the note opens in a split pane next to the reader using the existing split editor

### Requirement: Highlights saved to Markdown

The system SHALL save each highlight made in the reader as a Markdown block in the companion note
containing the quoted text, the page number, an optional comment, and a link back to that page.

#### Scenario: Highlight a passage

- **WHEN** the user selects text in a PDF and chooses Highlight, optionally typing a comment
- **THEN** a `> quoted text` block with the page link and comment is appended under a
  Highlights heading in the companion note and the reader shows the highlight

#### Scenario: Note changed elsewhere

- **WHEN** the companion note changed on disk since Copper last read it
- **THEN** Copper applies the highlight to the latest content using the revision check and never
  discards the external change

#### Scenario: Highlight removed from the note

- **WHEN** the user deletes a highlight block from the companion note
- **THEN** the reader no longer shows that highlight after the note is saved

#### Scenario: Jump from note to page

- **WHEN** the user follows a highlight's page link in the note
- **THEN** the reader opens the PDF at that page

### Requirement: Web clipping

The system SHALL save a web link as a library item by fetching the page in the main process,
extracting its readable content and writing it as a Markdown note with source frontmatter.

#### Scenario: Clip a page

- **WHEN** the user adds a URL to the library
- **THEN** Copper writes a note with the page title, `source` URL, `clipped` time and the article
  text as Markdown, and stores the main image as an attachment when one exists

#### Scenario: Page cannot be fetched

- **WHEN** the network is unavailable, the response is not HTML or PDF, or it exceeds the size limit
- **THEN** Copper creates a link-only note with the URL and the reason, so the item is not lost

#### Scenario: URL points to a PDF

- **WHEN** the fetched URL returns a PDF
- **THEN** Copper stores it as a PDF library item with the URL as its source

#### Scenario: Unsafe content

- **WHEN** the page contains scripts, forms or tracking pixels
- **THEN** the saved Markdown contains no scripts or remote images, only text, links and local
  attachments

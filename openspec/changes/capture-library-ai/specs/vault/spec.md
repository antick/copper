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

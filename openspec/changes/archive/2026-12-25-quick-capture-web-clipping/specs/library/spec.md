# Library

## ADDED Requirements

### Requirement: Web page clipping

The system SHALL save the article of a public web page as a Markdown note in the library folder, with
`type: web-clip`, `source` and `clipped` properties and without menus, ads or scripts.

#### Scenario: Clip a page

- **WHEN** the user chooses Clip web page and enters an address
- **THEN** a note with the article opens, its links have full addresses, and its pictures are saved in
  the attachment folder

#### Scenario: Pictures

- **WHEN** a picture can't be saved, or the user chose not to save pictures
- **THEN** the note links to it on its site, and Copper says how many could not be saved

#### Scenario: Cancel

- **WHEN** the user cancels while the page or its pictures download
- **THEN** no note and no pictures are left in the Vault

#### Scenario: Name taken

- **WHEN** a note with the page's title is already in the folder
- **THEN** the new note gets a number and nothing is overwritten

#### Scenario: No article

- **WHEN** the page has no readable article, needs a sign-in, is too large or can't be reached
- **THEN** Copper says why and writes nothing

#### Scenario: Private address

- **WHEN** the address or a redirect leads to a private network
- **THEN** Copper does not open it

#### Scenario: Untrusted page

- **WHEN** a page's title or author contains YAML
- **THEN** it stays text in one property

# Properties and backlinks

## Purpose

Notes expose structured frontmatter properties and inbound links so users can filter, organize, and navigate related Markdown without leaving the vault workspace.

## Requirements

### Requirement: Read properties

The system SHALL parse YAML frontmatter for a note path and return property values through `read_properties`.

#### Scenario: Open properties pane

- **WHEN** the user selects a note with frontmatter
- **THEN** the properties panel shows fields loaded via `read_properties`

### Requirement: Update properties

The system SHALL merge property updates through `update_properties` while preserving note body content outside frontmatter.

#### Scenario: Edit property field

- **WHEN** the user changes a property value in the panel
- **THEN** the renderer invokes `update_properties` and the note file frontmatter reflects the new value

### Requirement: Backlinks

The system SHALL list notes linking to the active path through `list_backlinks` for display in the backlinks section.

#### Scenario: View backlinks

- **WHEN** the user opens a note that other notes link to
- **THEN** the backlinks section lists incoming links from `list_backlinks`

### Requirement: Link extraction

The main process SHALL extract wiki and Markdown links from note content when indexing so backlink queries stay consistent with file contents.

#### Scenario: New wiki link saved

- **WHEN** the user saves a note containing a new wiki link to another note
- **THEN** a subsequent `list_backlinks` call on the target path includes the referencing note

### Requirement: Property suggestions

The system SHALL suggest property names and values already used in the Vault, most used first. A
suggestion SHALL never stop the user from entering a new name or value.

#### Scenario: Existing name

- **WHEN** the user adds a property and types `bud` while other notes use `budget`
- **THEN** `budget` is offered with the number of notes that use it

### Requirement: Backlinks from labelled links

The system SHALL count `[[Note|label]]` and `[[Note#Heading|label]]` as links to `Note`.

#### Scenario: Labelled link

- **WHEN** a note contains `[[Packing|the bags]]`
- **THEN** it is listed in the backlinks of `Packing`

### Requirement: Unlinked mentions

The system SHALL list notes that contain the title or file name of the open note and have no link to
it, and SHALL turn those mentions into links on request.

#### Scenario: What counts

- **WHEN** the name is in code, a heading, properties, a web address or another link
- **THEN** it is not a mention

#### Scenario: Link all

- **WHEN** the user links the mentions of several notes
- **THEN** Copper asks first, keeps the words as written, and says how many notes changed and failed

#### Scenario: Left out

- **WHEN** a note is archived, hidden, a template or a Journal entry
- **THEN** its mentions are not listed

## ADDED Requirements

### Requirement: Stable local anchors in exports
Copper SHALL preserve local heading, footnote and equation navigation in the reader and exported notes.

#### Scenario: Export a visible heading link
- **WHEN** a collection contains links by visible name or encoded spaces
- **THEN** each link targets the matching heading in its own article

#### Scenario: Heading and footnote share a name
- **WHEN** headings have IDs fn1 and fnref1 and a footnote is referenced twice
- **THEN** the outline selects the headings and both citations and their return links use distinct correct targets

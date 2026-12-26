## ADDED Requirements

### Requirement: Preserve reading targets
Copper SHALL keep annotations on moved and stationary passages, remember focused panes, and resolve search and link targets against original text.

#### Scenario: Organize a note
- **WHEN** sections containing identical quotes move
- **THEN** each mark and pending suggestion stays with its original passage

#### Scenario: Follow a reference from a split
- **WHEN** a user focuses a pane or opens a side preview and navigates onward
- **THEN** Back restores that pane's note and position

#### Scenario: Locate matches
- **WHEN** a search follows Unicode text or a citation follows an earlier mention
- **THEN** the original match is selected and the excerpt surrounds the citation

#### Scenario: Match headings
- **WHEN** formatting or hyphens differ in a valid heading link
- **THEN** the outline counts the reference at the heading navigation resolves

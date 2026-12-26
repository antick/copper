## ADDED Requirements

### Requirement: Direct navigation in Notes
Notes SHALL resolve copied reader anchors, record one jump per search double-click and open suggestions for editing in the target pane.

#### Scenario: Follow a copied anchor
- **WHEN** a reader follows a heading link
- **THEN** the generated id takes precedence over exact and normalized heading names

#### Scenario: Pin a search result
- **WHEN** a user double-clicks a search match
- **THEN** the tab is pinned and one Back returns to the prior location

#### Scenario: Open a suggestion across panes
- **WHEN** Open to review targets a pane in reading mode
- **THEN** it switches to editing and shows the suggestion for acceptance

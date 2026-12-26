## ADDED Requirements

### Requirement: Case-sensitive wiki destinations
Copper SHALL prefer the written casing within each path priority before falling back to case-insensitive lookup.

#### Scenario: Two files differ only in case
- **WHEN** a Vault contains Work/Plan.md and Work/plan.md with separate wiki citations
- **THEN** each citation opens and counts against its own note, renaming either updates only its references and Undo restores the original links

#### Scenario: No matching spelling
- **WHEN** only Work/Plan.md exists and a link names work/plan
- **THEN** the link still resolves to Work/Plan.md

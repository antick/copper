## ADDED Requirements

### Requirement: Locate indexed words
Copper SHALL use word prefixes and preserve original characters in Vault search previews and jumps.

#### Scenario: A suffix precedes the matching word
- **WHEN** searching for choke in a note containing artichoke before Choke
- **THEN** the preview, editor and reader locate Choke

#### Scenario: Accent differences
- **WHEN** searching for cafe in a note containing Café
- **THEN** Copper locates the original accented text

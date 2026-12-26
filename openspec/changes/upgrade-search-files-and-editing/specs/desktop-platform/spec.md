## ADDED Requirements

### Requirement: Speed limits

The project SHALL measure the built app for start, first index, search, a 1 MB note, typing and memory, and SHALL fail the check when a number is over its limit.

#### Scenario: Slower search

- **WHEN** a change makes a search slower than its limit
- **THEN** CI fails and names the number

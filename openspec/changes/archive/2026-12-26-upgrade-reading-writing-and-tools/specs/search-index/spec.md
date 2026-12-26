# Search index

## ADDED Requirements

### Requirement: Exact search options

Vault search SHALL offer match case, whole word and regular expression. A wrong expression SHALL be explained, and one that takes too long SHALL be stopped with a message.

#### Scenario: Whole word

- **WHEN** the user searches for `art` with whole word on
- **THEN** notes that only contain `party` are not listed

#### Scenario: Slow expression

- **WHEN** an expression takes longer than the limit
- **THEN** the search stops, says so and Copper stays usable

### Requirement: Several results for one note

Vault search SHALL list the matches of a note with their heading and line, and SHALL open the note at the chosen match.

#### Scenario: Three matches

- **WHEN** a note contains the word on three lines
- **THEN** three results are shown below the note, and the rest behind a count when there are many

### Requirement: Words on boards

Vault search SHALL find the text of cards, groups and arrows on boards and open the board.

#### Scenario: Sticky note

- **WHEN** a sticky note says call the hotel and the user searches for hotel
- **THEN** the board is listed with that text


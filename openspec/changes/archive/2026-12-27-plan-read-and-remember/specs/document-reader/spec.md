## ADDED Requirements

### Requirement: Column summary

A CSV table SHALL show for each column its kind, values, empty cells, different values, smallest, largest and, for numbers, average and spread.

#### Scenario: Numbers and text

- **WHEN** a column holds numbers and one word
- **THEN** the summary says how many cells are not numbers

### Requirement: Clean up a table

The user SHALL be able to remove repeated rows, trim spaces and split a column. Copper SHALL show what changes first, SHALL change the file only after the user agrees, and SHALL undo it in one step. Other cells SHALL stay as they are written.

#### Scenario: Repeated rows

- **WHEN** two rows are the same
- **THEN** the later one is marked, and removed only after the user agrees

#### Scenario: Split a column

- **WHEN** the user splits a column at a comma
- **THEN** new columns stand beside it and rows with fewer parts get empty cells

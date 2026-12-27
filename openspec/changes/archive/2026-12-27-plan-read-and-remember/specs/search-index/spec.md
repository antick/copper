## ADDED Requirements

### Requirement: Text of PDFs

Vault search SHALL find words in PDFs and name the page of each match. Opening a match SHALL show that page with the words marked. Reading PDFs SHALL NOT delay the search of notes, and hidden folders SHALL stay out.

#### Scenario: Match on page 8

- **WHEN** the user searches for words on page 8 of a PDF
- **THEN** the result names page 8 and opens there

#### Scenario: Changed PDF

- **WHEN** another program replaces a PDF
- **THEN** the results follow the new text

#### Scenario: Damaged or protected PDF

- **WHEN** a PDF cannot be read
- **THEN** notes are still found and the PDF is still listed by name

## ADDED Requirements

### Requirement: Calculations

The system SHALL offer the answer to an expression that is followed by `=` at the end of a line. It
SHALL support named values, percentages, units and functions, and SHALL work without the network.

#### Scenario: Add an answer

- **WHEN** the cursor is after `120 * 3 =` and the user presses Tab or clicks the offered answer
- **THEN** the note reads `120 * 3 = 360`

#### Scenario: Named values

- **WHEN** a line says `Days = 3` and another line ends with `Days * 100 =`
- **THEN** the offered answer is 300

#### Scenario: Numbers change

- **WHEN** the user changes a number or named value that an added answer depends on
- **THEN** the answer changes in the same edit, and one undo restores both

#### Scenario: Own answer

- **WHEN** the text after `=` is not what the expression gives
- **THEN** Copper leaves it as it is

#### Scenario: Not a calculation

- **WHEN** the line is in a code block or the properties, or can't be calculated
- **THEN** no answer appears and nothing changes

#### Scenario: Turned off

- **WHEN** Calculations is off in Settings
- **THEN** no answers are offered or changed

### Requirement: Signs that are text

The system SHALL show `*` and `_` in live preview where they do not mark bold or italic text.

#### Scenario: Multiplication and names

- **WHEN** a line has `2 * 3` or `snake_case`
- **THEN** both signs are shown

### Requirement: Code language suggestions

The system SHALL offer a language for a code block that has none, while the cursor is in the block
and its text clearly looks like that language.

#### Scenario: Take the suggestion

- **WHEN** the user clicks the suggestion, or presses Tab at the end of the opening fence
- **THEN** the language is written after the fence

#### Scenario: Unclear text

- **WHEN** the text is short, plain or fits several languages
- **THEN** no language is offered

# calculation-blocks Specification

## Purpose
Lets the user write several sums in a note and see each answer beside its line while typing.

## Requirements

### Requirement: Answers beside each line

In a fenced block named calc each line SHALL be worked out while typing, with its answer beside it, the current line marked, and a total. Only the typed text SHALL be saved. A line that cannot be worked out SHALL have no answer.

#### Scenario: Unknown word

- **WHEN** a line contains a word that is not a name, unit or function
- **THEN** no answer is shown for that line

#### Scenario: Label and comment

- **WHEN** a line says `Hotel: $140 * 3` or starts with a heading or comment mark
- **THEN** the label is ignored and the heading has no answer

#### Scenario: Reading mode and exports

- **WHEN** the note is read or exported
- **THEN** the answers are shown beside the lines

### Requirement: Copy answers

Choosing an answer SHALL copy it, and the block SHALL offer copying all lines with their answers.

#### Scenario: Copy one

- **WHEN** the user chooses an answer
- **THEN** it is on the clipboard and Copper says so

### Requirement: Totals of lines above

`sum`, `total` and `average` SHALL use the lines above up to a blank line or heading and SHALL leave out other totals.

#### Scenario: Total and average

- **WHEN** three costs are followed by total and average
- **THEN** the average is a third of the total

#### Scenario: Mixed units

- **WHEN** the lines above have money and lengths
- **THEN** no total is shown

### Requirement: Natural amounts

Calculations SHALL read names of several words, `10% off 250`, `5% on 200`, `15 as % of 60`, `5k`, `2M` and `3 million`, rates such as `$25/h * 8 h` and `60 km/h * 45 min`, and answers in hex, binary and octal.

#### Scenario: Rate

- **WHEN** a line says `60 km/h * 45 min`
- **THEN** the answer is 45 km

#### Scenario: Existing notes

- **WHEN** a note uses sums from before this change
- **THEN** their answers stay the same

### Requirement: Name suggestions

While typing in a calculation the block SHALL suggest names from the note with their values.

#### Scenario: Insert a name

- **WHEN** the user types hou and presses Tab
- **THEN** hourly rate is inserted

#### Scenario: Unit after a number

- **WHEN** a name hourly rate exists and the user types 6 h and presses Enter
- **THEN** a new line starts and 6 h stays as written

### Requirement: Currency conversion

With rates turned on, a conversion SHALL show the date of the rate and SHALL store the rate in the line, so that its answer does not change later.

#### Scenario: Later rates

- **WHEN** newer rates arrive
- **THEN** a line with a stored rate keeps its answer

#### Scenario: Rates off

- **WHEN** currency rates are off
- **THEN** conversion shows no answer and nothing is downloaded

### Requirement: Questions

A line that starts with a question mark SHALL be answered by the chosen assistant only when the user asks. The assistant SHALL return a formula, which Copper works out and saves after the question.

#### Scenario: Numbers change

- **WHEN** a name in that formula changes
- **THEN** the answer changes without asking again

#### Scenario: Not a formula

- **WHEN** the reply is not a formula
- **THEN** no answer is saved and the user is told

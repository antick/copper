# Library

## ADDED Requirements

### Requirement: PDF contents and page fit

The reader SHALL show the contents of a PDF that has them, mark the current chapter, open the chosen one, and SHALL fit the whole page as well as the width.

#### Scenario: Resize

- **WHEN** the page is fitted and the window changes size
- **THEN** the page still fits

#### Scenario: No contents

- **WHEN** the PDF has no contents
- **THEN** the control says so and cannot be used

### Requirement: Protected PDFs

The reader SHALL ask for the password of a protected PDF and open it. The password SHALL NOT be written to disk.

#### Scenario: Wrong password

- **WHEN** the password is wrong
- **THEN** the reader says so and asks again

### Requirement: Area highlights

The user SHALL be able to draw a box on a page and save it as a picture in the companion note with a link to the page. The PDF SHALL stay unchanged.

#### Scenario: Save a chart

- **WHEN** the user draws a box around a chart
- **THEN** the note has the picture and a page link, and the reader lists the highlight


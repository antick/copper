## ADDED Requirements

### Requirement: Reading ruler

The PDF reader SHALL offer a ruler that marks the current line and dims what follows. Buttons and arrow keys SHALL move it line by line, down one column and then the next, and on to the next page.

#### Scenario: Two columns

- **WHEN** the ruler leaves the last line of the left column
- **THEN** it goes to the first line of the right column

#### Scenario: Scanned page

- **WHEN** a page has no text
- **THEN** the ruler says so and the page stays readable

### Requirement: Dark PDF pages

The reader SHALL be able to show pages in dark colors. The PDF, saved pictures and exports SHALL stay as they are. The choice SHALL be remembered.

#### Scenario: Turn on dark pages

- **WHEN** the user turns on Dark pages
- **THEN** pages are dark in every PDF and the file is unchanged

### Requirement: Two places in one PDF

The reader SHALL be able to show a second place of the same PDF beside the first, each with its own page and zoom and with shared highlights.

#### Scenario: Open beside

- **WHEN** the user opens the target of a link beside the page
- **THEN** the first side keeps its place

### Requirement: Back and forward in a PDF

After a jump through a link, the contents, find or a highlight, the user SHALL be able to go back to the place before and forward again.

#### Scenario: Return from a link

- **WHEN** the user follows a link and goes back
- **THEN** the reader shows the page and position from before

### Requirement: PDF link previews

Resting on a link inside a PDF, or focusing it, SHALL show the place it goes to, with actions to go there or open it beside. Web links SHALL show their address.

#### Scenario: Preview a figure

- **WHEN** the user rests on a link to a figure
- **THEN** a small picture of that part of the page shows and the page does not move

### Requirement: Highlight colors

The user SHALL be able to give a PDF highlight one of four colors and to filter the list by color. The color SHALL be kept in the companion note. Highlights from before SHALL stay yellow.

#### Scenario: Green highlight

- **WHEN** the user highlights text in green
- **THEN** the link in the companion note holds the color and other Markdown apps still open the page

### Requirement: Reading list

Copper SHALL list Library items as unread, reading or done with how far the user got, and offer to continue. The state SHALL be a property of the note. The sidebar entry SHALL show when the list has an item.

#### Scenario: Continue a PDF

- **WHEN** the user opens a PDF from Continue reading
- **THEN** it opens at the page where the user stopped

#### Scenario: Old item

- **WHEN** a Library item from before has no state
- **THEN** it is not on the list until the user adds it

### Requirement: Read aloud

Copper SHALL read notes and clipped pages aloud with the voices of the computer, mark the sentence, and offer pause, next, previous, speed and voice. The text SHALL NOT leave the computer.

#### Scenario: No voices

- **WHEN** the computer has no voice
- **THEN** Copper says so and how to add one

#### Scenario: Online voice

- **WHEN** a voice of the system needs the internet
- **THEN** Copper does not offer it

# Library

## Purpose
Lets users collect PDFs in their Vault, read them inside Copper, and keep notes and
highlights for each item as plain Markdown they own.

## Requirements

### Requirement: Library items

The system SHALL treat a PDF file in the Vault as a library item with exactly one companion
Markdown note that records the item's source in frontmatter.

#### Scenario: Add a PDF

- **WHEN** the user chooses Add to library and picks a PDF outside the Vault
- **THEN** Copper copies the PDF into the configured library folder, creates a companion note with
  `type: library-item`, `source` and `added` frontmatter, and opens the PDF in a reader tab

#### Scenario: Name collision

- **WHEN** a file with the same name already exists in the library folder
- **THEN** Copper adds a numeric suffix to the new PDF and its note and never overwrites the
  existing files

#### Scenario: PDF already in the Vault

- **WHEN** the user opens a PDF that is already in the Vault and has no companion note
- **THEN** Copper offers to create the companion note without moving or copying the PDF

#### Scenario: Companion note found again

- **WHEN** the PDF or its note is renamed or moved inside the Vault
- **THEN** Copper updates the note's `source`, its link to the PDF and its highlight links, and
  still finds the companion note, also in a note or reader that is open

#### Scenario: Moved outside Copper

- **WHEN** the PDF or its note is moved with another app and the PDF keeps its name
- **THEN** opening the PDF finds the note, repairs its `source` and links, and shows its highlights

#### Scenario: Companion note archived

- **WHEN** a PDF's only companion note is in Archive
- **THEN** the reader still shows its highlights and offers Restore note, and restoring it, adding a
  highlight or adding an AI answer moves that note back instead of creating a second one, with a
  numeric suffix when its old name is taken

#### Scenario: Several features need the note

- **WHEN** the reader and the assistant both write about a PDF that has no note yet
- **THEN** the first creates the note and the other uses the same one

#### Scenario: Two PDFs with the same name

- **WHEN** two folders hold different PDFs with the same file name
- **THEN** each PDF uses only its own companion note, and renaming one leaves the other's note alone

#### Scenario: PDF too large

- **WHEN** the user adds a PDF larger than 200 MiB, the most the reader can open
- **THEN** Copper says so and copies nothing

### Requirement: Library inbox

The system SHALL place new library items in a configurable inbox folder until the user moves them.

#### Scenario: Default inbox

- **WHEN** the user adds an item and has not changed library settings
- **THEN** the PDF and note are written under `Library/Inbox/` in the Vault

#### Scenario: Folder renamed

- **WHEN** the library folder or a folder above it is renamed in Copper
- **THEN** new items go to the renamed folder

### Requirement: PDF reader

The system SHALL open PDF files from the Vault in a reader tab with page navigation, zoom, text
selection and in-document search, without modifying the PDF file.

#### Scenario: Open a PDF

- **WHEN** the user opens a PDF from the file tree, search or a link in a note
- **THEN** a reader tab shows the document and remembers the last page per file across restarts

#### Scenario: Renamed PDF keeps its page

- **WHEN** a PDF or a folder with it is renamed or moved in Copper
- **THEN** the reader stays at the last page read

#### Scenario: Unreadable PDF

- **WHEN** the PDF is encrypted, damaged or removed while open
- **THEN** the reader shows the reason and offers to open the file in the system viewer, and
  Copper keeps running

#### Scenario: PDF replaced while open

- **WHEN** another app writes a new version of an open PDF
- **THEN** the reader shows the new version at the same page and zoom

#### Scenario: Reader beside the note

- **WHEN** the user opens the companion note from the reader
- **THEN** the note opens in a split pane next to the reader using the existing split editor

### Requirement: Highlights saved to Markdown

The system SHALL save each highlight made in the reader as a Markdown block in the companion note
containing the quoted text, an optional comment, and a standard Markdown link to that page of the
PDF (`file.pdf#page=N`).

#### Scenario: Task board under the highlights

- **WHEN** the Highlights section of the companion note holds a task board
- **THEN** a new highlight goes below the board and the board stays the same

#### Scenario: Highlight a passage

- **WHEN** the user selects text in a PDF and chooses Highlight, optionally typing a comment
- **THEN** a `> quoted text` block with the page link and comment is appended under a
  Highlights heading in the companion note and the reader shows the highlight

#### Scenario: Comment canceled

- **WHEN** the user cancels a comment and then highlights another passage
- **THEN** the canceled comment is not saved

#### Scenario: Comment that looks like a heading

- **WHEN** a comment line starts with `# `
- **THEN** it is saved as text, and later highlights go below that comment

#### Scenario: Note changed elsewhere

- **WHEN** the companion note changed on disk since Copper last read it
- **THEN** Copper applies the highlight to the latest content using the revision check and never
  discards the external change

#### Scenario: Highlight removed from the note

- **WHEN** the user deletes a highlight block from the companion note
- **THEN** the reader no longer shows that highlight after the note is saved

#### Scenario: Jump from note to page

- **WHEN** the user follows a highlight's page link in the note
- **THEN** the reader opens the PDF at that page

### Requirement: Web page clipping

The system SHALL save the article of a public web page as a Markdown note in the library folder, with
`type: web-clip`, `source` and `clipped` properties and without menus, ads or scripts.

#### Scenario: Clip a page

- **WHEN** the user chooses Clip web page and enters an address
- **THEN** a note with the article opens, its links have full addresses, and its pictures are saved in
  the attachment folder

#### Scenario: Pictures

- **WHEN** a picture can't be saved, or the user chose not to save pictures
- **THEN** the note links to it on its site, and Copper says how many could not be saved

#### Scenario: Cancel

- **WHEN** the user cancels while the page or its pictures download
- **THEN** no note and no pictures are left in the Vault

#### Scenario: Name taken

- **WHEN** a note with the page's title is already in the folder
- **THEN** the new note gets a number and nothing is overwritten

#### Scenario: No article

- **WHEN** the page has no readable article, needs a sign-in, is too large or can't be reached
- **THEN** Copper says why and writes nothing

#### Scenario: Private address

- **WHEN** the address or a redirect leads to a private network
- **THEN** Copper does not open it

#### Scenario: Untrusted page

- **WHEN** a page's title or author contains YAML
- **THEN** it stays text in one property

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

### Requirement: Reading ruler

The PDF reader SHALL offer a ruler that marks the current line and dims what follows. Buttons and arrow keys SHALL move it line by line, down one column and then the next, and on to the next page.

#### Scenario: Two columns

- **WHEN** the ruler leaves the last line of the left column
- **THEN** it goes to the first line of the right column

#### Scenario: Scanned page

- **WHEN** a page has no text
- **THEN** the ruler says so and the page stays readable

#### Scenario: Only the end of a page is on screen

- **WHEN** no text of the page is on screen and the user moves the ruler down
- **THEN** it goes to the first line of the next page

#### Scenario: PDF changed on disk

- **WHEN** another program writes the PDF again while the ruler is on
- **THEN** the ruler goes on at the page on screen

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

#### Scenario: Read a page again

- **WHEN** the user marks a clipped page as unread
- **THEN** it opens at its start the next time, also when its tab is still open
- **AND** a search result or a link to a heading still opens at its place

#### Scenario: Old item

- **WHEN** a Library item from before has no state
- **THEN** it is not on the list until the user adds it

### Requirement: Read aloud

Copper SHALL read notes and clipped pages aloud with the voices of the computer, mark the sentence, and offer pause, next, previous, speed and voice. The text SHALL NOT leave the computer.

#### Scenario: No voices

- **WHEN** the computer has no voice
- **THEN** Copper says so and how to add one

#### Scenario: Address in a sentence

- **WHEN** a sentence in the reading view has an address, which is not read
- **THEN** Copper marks that sentence, and the right one of short sentences after it

#### Scenario: Online voice

- **WHEN** a voice of the system needs the internet
- **THEN** Copper does not offer it

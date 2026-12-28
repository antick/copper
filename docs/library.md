# Library

Copper keeps PDFs and web pages in your Vault, next to your notes. You read and highlight PDFs in Copper, and
your highlights are saved as Markdown in a note you own. The PDF file itself is never changed.

![A PDF in the reader with one highlight and the list of highlights](images/library.png)

## Add a PDF

Choose **Add PDF to Library…** from the command palette and pick a file. Copper copies it to
`Library/Inbox` and creates a companion note beside it. The original file stays where it was. You
can change the folder in **Settings → Files & Links → Library folder**, and move the PDF or its note
to any other folder later.

- If the name is taken, the copy gets a number. Nothing is overwritten.
- A PDF can be up to 200 MiB.

A PDF that is already in the Vault opens from the file tree, the note list or a link in a note. If it
has no companion note yet, choose **Create note** in the reader. The PDF stays where it is.

## Clip a web page

Choose **Clip web page…** from the command palette or the **+** menu beside Folders, and enter the
address. Copper downloads the page and saves the article as a note in the library folder, without
menus and ads. The note keeps the address and the date in its properties.

- **Save its pictures too** puts up to 50 pictures in your attachment folder. A picture that can't be
  saved stays a link to the site.
- Pages behind a sign-in don't work, and neither do pages that build their text with scripts.
- Copper asks the site for the page once, without your browser's cookies. It never opens addresses on
  your own network.

## Read

The reader has page navigation, zoom, **Fit width**, **Fit page** and find. **Contents** lists the chapters of
a PDF that has them and marks the current one. It opens each PDF at the page where you
stopped. When another app replaces an open PDF, the reader shows the new version at the same page.
If a PDF is damaged, the reader says so and can open it in your system viewer.

A protected PDF asks for its password. Copper keeps the password only in memory while the reader is
open and never saves it.

**Open note** opens the companion note beside the PDF.

- **Reading ruler** underlines the current line and dims what follows. Move it with its buttons or the up and down arrow keys. It reads down one column and then the next. `Esc` turns it off. Scanned pages have no text for it.
- **Dark pages** shows pages in dark colors in every PDF. Photos keep their colors, and the file does not change.
- **Second place** shows another part of the same PDF beside the first, with its own page, zoom and find. Both share the highlights.
- **Back** and **Forward** return to the places before and after a jump through a link, the contents, find, a highlight or the page number. The keys are `Alt+Left` and `Alt+Right`.
- Rest on a link, or move to it with `Tab`, to see where it goes. Then choose **Go to page** or **Open beside**.

## Find words in PDFs

Vault search also finds words inside PDFs. A result names the page, and opening it marks the words there. Use the type filter in the search window to see only notes, PDFs or boards.

Copper reads the text of PDFs in the background after your notes, so a new PDF can take a moment. Scanned pages have no text to find. A damaged or protected PDF is found by its name only. A search for an expression or for exact letters looks through a limited amount of PDF text. Copper says so when some PDFs were left out. Searches from the command line and from other AI apps don't look inside PDFs.

## Keep a reading list

**Reading list** in the sidebar shows your PDFs and clipped pages with how far you got. **Continue reading** opens one where you stopped. New PDFs and pages join by themselves, and the menu of a file adds older ones, marks one as done or removes it. The state is a property in the note.

## Listen to a note

Choose **Read aloud** in the menu of a note, or **Read this note aloud** in the command palette. Copper marks each sentence as it reads. The bar has play, the previous and next sentence, speed and voice.

Copper uses only voices that work on your computer, so your text is not sent anywhere. If there is no voice, Copper says how to add one. When you go on after a pause, the current sentence starts again.

## Highlight

Select text on one page, then choose **Highlight** or **Add comment…**. **Highlights** lists them all.
Select one to go to its page. Choose yellow, green, blue or pink for a highlight, change it later in the list, and
filter the list by color. The note keeps the color in the link, such as `paper.pdf#page=4&color=green`. Scanned pages without a text layer have no text to select.

To keep a table or a chart, choose **Highlight an area** and draw a box on the page. **Save picture** puts a
picture of that area in your attachment folder and in the companion note. The PDF stays unchanged.

Each highlight is a quote in the companion note, with a link to its page:

```markdown
---
type: library-item
source: "Library/Inbox/paper.pdf"
added: 2026-12-25
---

# paper

[Open PDF](paper.pdf)

## Highlights

> Local first notes keep your data on disk.
> [p. 1](paper.pdf#page=1)

Compare with last year's results.

> ![Page 4 of paper.pdf](attachments/pasted-20261225-101500.png)
> [p. 4](paper.pdf#page=4&area=120,300,640,280)
```

To remove a highlight, delete its quote and link from the note. You can write anything else in the
note, and other Markdown apps can read all of it.

## Move and rename

When you rename or move a PDF or its note in Copper, the links between them follow. If you move one
with another app and the PDF keeps its name, Copper repairs the links the next time you open the PDF.
If the note is in Archive, the reader still shows the highlights and offers **Restore note**.

## Summaries

If you set up the optional [assistant](assistant.md), it can summarize a PDF or explain selected text,
with links to the pages it used. Without it, nothing in a PDF leaves your computer.

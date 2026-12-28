# Writing in notes

Everything on this page is saved as Markdown in your note. Other Markdown apps can read all of it.

## Show and link other notes

| Write | Result |
| --- | --- |
| `![[Plan]]` | The whole note, inside this one |
| `![[Plan#Budget]]` | One section of it |
| `![[Plan#^k3x9qa]]` | One paragraph of it |
| `![[map.png\|300]]` | A picture, 300 pixels wide |

Put it on a line of its own. The text follows its note, and exports include it. Notes that show each
other stop after the first level and show a link.

Type `((` and some words to find a paragraph in any note. Choose one to link to it. Copper adds a
short id such as `^k3x9qa` to the end of that paragraph, so the link still works when the text around
it changes. If the paragraph changed in the meantime, Copper writes nothing and tells you.

## See links on a map

**Map** in the sidebar shows all notes, boards and links. Drag to move, scroll to zoom and click to
open. The list beside it has the same notes for the keyboard. Hidden folders, templates and archived
notes are left out.

The map button in the Properties pane shows the open note with the notes around it. Choose one to put
it in the middle, and choose the middle to open it.

## Calculate

Choose **Calculation** in the `/` menu, or write a code block named `calc`. Every line shows its answer
while you type. Only what you type is saved.

````markdown
```calc
# Trip
Hotel: $140 * 3
Flight = $420
Food = $45 * 4   // four days
total

hourly rate = $25/h
hourly rate * 6 h
10% off 250
15 as % of 60
255 in hex
```
````

- `name = …` gives an amount a name, which can have several words. Text before a colon is a label.
- `total`, `sum` and `average` read the lines above, up to an empty line or a heading. They never count
  other totals, and they stay empty when the amounts don't fit together.
- Rates work with their unit: `60 km/h * 45 min` is 45 km.
- `5k`, `2M` and `3 million` are numbers.
- Click an answer to copy it. **Copy with answers** copies the whole block.
- A line with a word that Copper does not know has no answer.

Sums in normal text still work. End one with `=` and press `Tab`.

### Currencies

Turn on **Currency rates** in **Settings → Editor**, then write `€100 in USD`. Copper downloads the daily
reference rates of the European Central Bank, at most twice a day, and sends nothing from your notes.
When you leave the line, Copper adds the rate it used, such as `@ 1.0842`. The answer then never
changes. Remove the rate to use a new one. When a download fails, Copper tries again a few minutes later.

### Questions

Start a line with `?` and write a question, such as `? how much per person`. **Ask AI** sends the question,
the lines above it in the same block, and the names set anywhere in the note with their values to your
[assistant](assistant.md). The reply has to be a
formula. Copper saves it after the question and works out the answer itself, so it changes with your
numbers and nothing is sent again.

## Properties in all notes

**Open all properties** in the command palette lists every property name with its values and notes.
**Rename in all notes…** says how many notes change first. Notes that already have the new name stay as
they are and are named in the message. Saved views that use the property follow the new name. **Undo** is in the same message. Names that Copper uses itself,
such as `tags`, can't be renamed.

## Unused images

**Find unused images…** in the command palette lists pictures that no note, board, sketch, Journal entry
or issue names. A picture that shares its file name with one in use is not listed. Copper checks again
before it moves the chosen ones to your system Trash.

## Write several notes as one page

Right-click a folder and choose **Write as one page**, or select several files and use the same button. Copper makes a note that lists them:

```markdown
---
combined: true
---

- [[First chapter]]
- [[Second chapter]]
  - [[The harbor]]
  - What the storm sounds like
```

The page shows all these notes one after another. Type in any of them. Each one is saved in its own file, and the arrow keys go from one to the next.

The outline beside the page is the list. Drag an entry, or press `Alt` with an arrow key, to move it with everything below it. A line without a link is a plan, and **Create the note** makes a note of it. No file gets another name when you change the order.

**List** shows the Markdown. **Export…** makes one document of the page.

## Review notes

Copper can bring a note back after some time, so that you remember it. Run **Add this note to review or take it out** from the command palette. **To review** then shows up in the sidebar with the number of notes that are due.

You see the title first. Try to remember the note, show its text, and choose **Forgot**, **Hard**, **Good** or **Easy**. After **Forgot** the note comes back tomorrow. After the other answers it comes back later each time, at the latest after a year. You can undo an answer.

Copper saves the days in `.copper/review.json` in your Vault, not in your notes. A schedule follows its note when you rename or move it in Copper. An archived note does not come back.

If you use the assistant, you can turn on **Ask a question about each note** in **Settings → Assistant**. This sends the note to your AI. Notes that you keep from AI show their title only.

## Daily notes of a week

Run **Open week of daily notes** from the command palette to read and write seven days on one page. A day without a note has an empty field. Copper makes the note from your template when you write the first letter.

If Copper can't save a day, the text stays on this computer. It moves to a list above the days, where you can go on writing, save it or discard it. The list stays when you changed the folder or the names of your daily notes.

## Turn a recording into text

Choose **Write as text** on a recording in a note. The first time, Copper asks to download an open speech model of 78 MB from huggingface.co. After that it works without the internet, and your recordings stay on your computer.

The text goes below the recording. Each part has its time, and a click on it plays from there. You can stop at any time, and then nothing is written. Read the text through, because the model gets some words wrong.

Files over 150 MB are too large. **Remove the downloaded speech model** in the command palette frees the space.

## Fact cards

A `card` block shows the properties of the note, with the picture from `picture`, `image`, `cover` or `photo`:

````markdown
```card
```
````

Name another note and choose what to show:

````markdown
```card
note: [[Ada]]
show: born, known for
```
````

## Export

**Word, ePub and styles…** in the three-dot menu of a note exports it as PDF, HTML, Word, ePub or a website. Right-click a folder and choose **Export notes…** to put several notes in one document.

- **Page** looks like Copper's PDF export.
- **Manuscript** has wide lines in a typewriter font.
- **Book** has small pages with a serif font.

A website has one page for each note. Links between the notes work, and it needs no server. Formulas are text in Word files.

## Links from other apps

**Copy link for other apps** in the menu of a file gives a `copper://` address. It opens the file from a calendar, a browser or a to-do app on this computer. You can also write such links:

| Link | Opens |
| --- | --- |
| `copper://open?vault=Home&path=Plan.md` | A file, with `&heading=Budget` at a heading |
| `copper://search?query=beans` | A search |
| `copper://today` | The Today page |

A link can only show things. It never changes your files.

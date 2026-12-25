# Design

## Calculations

- `shared/calculate.ts` is a small parser. It never runs text as code and needs no new dependency.
  It knows numbers, percentages, named values, common units, currency signs and functions.
- An answer is plain text in the note. Nothing marks it in the file. The editor treats an answer as
  its own when it equals what the expression gives. It follows later edits while its text is left
  alone. A different answer is the user's, and stays.
- An update is part of the edit that caused it, so one undo takes both back.
- The answer is offered as faint text after `=`. `Tab` or a click adds it, and it is announced.
- Code, properties and notes above the size limit for decorations are left out.
- There is no currency conversion, because rates need the network. Two currencies in one expression
  give no answer.

## Code language

A short list of clear signs for each common language decides. The general guesser of the highlighter was
tried first. It took short Java for C# and a log file for CSS. A guess is shown only when one language
clearly leads, and nothing is written before the user takes it.

## Copied text

The main process reads the clipboard. The capture window gets the text only when it asks. Filling it
in at the start is off by default. That text is not kept as a draft, so a copied password is never
stored. Text that a password manager marks as hidden is not filled in.

## Command line

- The same program handles the commands. It answers before the single-instance check, the windows and
  the display are set up, so it works while Copper is open and without a screen.
- Commands use the native functions of the app. They only read files or add new ones.
- They never change the text of existing files. Adding an issue can change the saved order of others,
  as it does in the app.
- Only Vaults that were opened in Copper can be reached.
- `--key` makes a retry safe. The key is stored in `command-line.db` before the file is made and
  completed after it. A repeat gives the first answer. If the first run was cut off, the repeat stops
  with an error, because Copper can't tell if the file was made.
- Two processes now use one index. A busy index must not be taken for a damaged one and deleted.
- Settings can add a `copper` command in `~/.local/bin`. A file there that Copper did not write is
  never replaced.

## Boards from outlines

`shared/diagram.ts` holds the list of boxes and arrows, its limits, the reader for nested lists and the
layout in rows. The assistant and the command line give the same list as JSON. The result is a normal
`.canvas` file, and the assistant writes nothing before the user asks for the board.

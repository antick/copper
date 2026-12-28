# Command line

`copper` can work with a Vault from a terminal, a script or an AI agent on the same computer. It answers in the terminal. Only `copper open` shows a window. Copper can be open or closed.

It works on macOS and Linux. It is not available on Windows.

## Set it up

1. Open **Settings → Workspace → Command line** in Copper.
2. Choose **Add**. This adds `copper` to `~/.local/bin`.
3. If your terminal can't find `copper`, add `~/.local/bin` to your `PATH`.

Copper never replaces a file that it did not add. The Linux `.deb` package already has the command.

## Commands

| Command | What it does |
| --- | --- |
| `copper vaults` | Lists the Vaults that you opened in Copper. |
| `copper search beans` | Finds notes. `--limit` takes 1 to 50. |
| `copper read "Inbox/Plan.md"` | Prints a file of the Vault. |
| `copper note "An idea"` | Adds a note. `--title` and `--folder` are optional. |
| `copper issue "Call Sam" --due 2026-12-31` | Adds an issue. It also takes `--body`, `--priority`, `--label` and `--project`. |
| `copper issues --ready` | Lists open issues, most urgent first. See [Issues](#issues). |
| `copper journal "A thought"` | Adds a Journal entry. |
| `copper board --title Plan < boxes.json` | Adds a board from boxes and arrows. |
| `copper open "Inbox/Plan.md"` | Shows a file in Copper. `--heading` goes to a heading. |
| `copper export Book --format epub` | Exports a note, a folder or several notes. |
| `copper mcp` | Lets another AI app use notes. See [Assistant](assistant.md#other-ai-apps). |
| `copper help` | Shows all options. |

Notes, Journal entries and boards also take their text from another program:

```sh
git log --oneline -5 | copper note --title "This week"
```

A command uses the Vault you used last. Choose another one with `--vault` and its name, path or id.

## Export

```sh
copper export Trip.md                       # Trip.pdf
copper export Trip.md -o trip.docx          # the ending chooses the format
copper export Book --format epub --style book
copper export Notes --format site -o public
```

The formats are `pdf`, `html`, `docx`, `epub` and `site`. The styles are `page`, `manuscript` and `book`. `--contents` starts a single note with a list of its headings.

Copper prints the path of the new file. It does not replace a file unless you add `--force`. It can run while Copper is open, and on Linux without a display.

A path can start at the Vault or at the folder you are in. Inside a Vault, the command uses that Vault.

## Issues

| Command | What it does |
| --- | --- |
| `copper issues` | Lists open issues. `--ready`, `--status`, `--project`, `--label` and `--limit` narrow the list. |
| `copper issue show WEB-14` | Prints an issue with its comments. |
| `copper issue claim WEB-14` | Takes an issue. It fails when another program has it. |
| `copper issue update WEB-14 --status in_review` | Changes values. An empty text such as `--due=` takes one out. |
| `copper issue comment WEB-14 "Done with the text"` | Adds a comment. |
| `copper issue ask WEB-14 "Which photo?" --option Coast --option Harbor` | Asks you. Your answer becomes a comment. |
| `copper issue hand-over WEB-14 "Check the second table"` | Lets you check finished work. |
| `copper issue release WEB-14` | Gives the issue back. |

`issue` and `issue update` also take `--plan`, `--repeat`, `--estimate`, `--parent` and `--blocked-by`.

`--as` names the program that works. You see the name in the issue. A program can also set `COPPER_AGENT`.

## Boards

```json
{
  "nodes": [
    { "id": "a", "text": "Idea", "shape": "ellipse" },
    { "id": "b", "text": "Ready?", "shape": "diamond" },
    { "id": "c", "text": "Release" }
  ],
  "edges": [
    { "from": "a", "to": "b" },
    { "from": "b", "to": "c", "label": "yes" }
  ]
}
```

Copper places the cards. `shape` and `label` are optional.

## Scripts and AI agents

- `--json` prints one JSON object. It has `"ok": true` with the answer, or `"ok": false` with an `error` that has a `code` and a `message`.
- The exit code is 0 when it worked, 1 when it failed and 2 when the command was wrong.
- `--key` makes it safe to run a command again. The same key with the same content gives the first answer and changes nothing. It works for commands that add something and for changes of an issue. Copper remembers keys for 30 days.
- If a run with a key was stopped halfway or could not store its answer, a repeat fails with `unknown_outcome`. Check the Vault, then use a new key.

## What it can reach

- Only Vaults that you opened in Copper, and only files inside them.
- It adds files and changes issues. It never deletes files or changes the text of a note. Only `copper mcp` can change notes, when you allow it.
- `read` can print any text file in the Vault, also in folders that you hid. `search` leaves hidden folders out.

# Proposal

## Why

Small sums, copied text and simple diagrams still need another app. Scripts and AI agents that run
on the same computer can only reach a Vault by editing its files, without Copper's rules for names,
issue ids and folders.

## Current behavior

- Notes have no calculations. A code block without a language has no colors.
- Quick capture starts empty or with the unsaved text.
- `copper` opens the app, a Markdown file or the capture window. It prints nothing.
- Boards are drawn by hand.

## What Changes

- **Calculations**: an expression that ends with `=` shows its answer, which can be added to the note.
  An added answer follows the numbers it came from.
- **Code language**: a code block without a language offers the one its text looks like.
- **Copied text in Quick capture**, from a button or, when turned on, at the start.
- **Command line**: `copper` can list Vaults, search, read, and add notes, issues, Journal entries and
  boards, with JSON answers and safe retries.
- **Boards from outlines**: a nested list becomes a board with connected cards. The assistant can
  draw one from any note.

Non-goals: currency exchange rates, graphs of functions, reading the selection of other apps,
changing or deleting existing files from the command line, a command line on Windows, and live
sessions in which an agent works on an open board.

## Capabilities

### Modified Capabilities

- `markdown-editor`: Calculations and code language suggestions.
- `journal`: Copied text in Quick capture.
- `desktop-platform`: Command line.
- `boards`: Boards from outlines.
- `assistant`: Draw a note as a board.

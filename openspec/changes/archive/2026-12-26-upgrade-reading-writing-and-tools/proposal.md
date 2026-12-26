# Proposal

## Why

Reading mode, the editor and the tools around them miss things people expect every day: wiki links show as raw text in reading mode, a table turns back into Markdown when it is clicked, and boards have no copy or paste. This change closes those gaps in one pass so that notes look and behave the same everywhere in Copper.

## What Changes

Current behavior was checked in the code on 26 December 2026. Numbers refer to the agreed list of 75 items, which `tasks.md` tracks one by one.

- **Reading mode (1 to 16):** wiki links, highlights, hidden comments and block ids, sized image embeds and a small set of safe HTML tags. Outside changes are tinted, shown when off screen, and keep the section being read. Find marks all matches with a count and both directions. Diagrams follow the theme, explain mistakes and can be copied or shown as code. Images can be copied. Wide content fades at the edge. Text size, heading keys, properties and line numbers are added.
- **Editor (17 to 30):** formulas and diagrams are drawn while writing. Table cells are edited in place. The `/` menu, footnotes, formula suggestions, closing pairs, a contents block, a word count, spell check, formatted copy and right-to-left text are added.
- **Links and properties (31 to 36):** notes, sections and paragraphs can be embedded, paragraphs can be linked, and links can be seen as a map. Properties get an index page with rename. Unused images can be moved to Trash.
- **Tabs and search (37 to 45):** a recent tab switcher, folder names on tabs with the same name, reopening and closing several tabs, a choice of where quick open puts a note, exact search options, several results per note and search inside boards.
- **Calculations (46 to 58):** a calculation block with live answers, totals, longer names, natural percentages, short numbers, rates, number bases, suggestions, optional currency conversion and optional questions answered with a formula.
- **Focus (59 to 64):** named session plans, automatic starts, notifications that name the next step, sounds and a plan timeline.
- **Boards (65 to 69):** copy, paste, duplicate, snapping, export as PNG or SVG, copy as image and keys for mind maps.
- **PDF reader (70 to 73):** contents, fit page, passwords and area highlights.
- **App (74 to 75):** a card with what changed after an update and an accent color.

**Changed defaults:** on Linux and Windows `Ctrl+Tab` opens the recent tab switcher. Next and previous tab move to `Ctrl+Page Down` and `Ctrl+Page Up` there.

**Non-goals:** settings in a configuration file, a reader-only mode, encryption of notes, several Vaults in one window, filling in PDF forms, importers, a visual formula editor, charts of calculations, extra map styles, custom pointers and a system file preview extension.

## Capabilities

### New Capabilities
- `link-map`: a visual map of the links around one note or in the whole Vault.
- `calculation-blocks`: blocks in a note where each line is worked out as it is typed.

### Modified Capabilities
- `document-reader`: note syntax, outside changes, Find, diagrams, images, wide content, text size and properties in reading mode.
- `markdown-editor`: live formulas and diagrams, table editing, menu entries, footnotes, suggestions, pairs, contents, counts, spell check, formatted copy and text direction.
- `properties-backlinks`: embeds, paragraph links, the properties page and rename.
- `notes-workspace`: tab switcher, tab names, reopening and closing tabs, opening from quick open, unused images.
- `search-index`: exact search options, several results per note, words on boards.
- `focus`: session plans, automatic starts, notifications, sounds and the timeline.
- `boards`: editing, snapping, export and mind map keys.
- `library`: PDF contents, fit page, passwords and area highlights.
- `settings-session`: accent color, currency rates and spell check settings.
- `application-shell`: the card with what changed.

## Impact

- Renderer: `apps/desktop/src/reader`, `features/editor`, `features/boards`, `features/focus`, `features/library`, `features/search`, `features/tabs`, `features/properties`, `components/shell` and settings routes.
- Main process: new read commands for links, properties, embeds and unused images, a property rename, a rates download that is off by default, and spell check menus. The search index gains board text and block ids, so it rebuilds once.
- Shared: the calculator grammar and `focus.json`, which gains optional fields that older files do not need.
- Dependencies: no new runtime service. Formulas and diagrams reuse the libraries that reading mode already ships.
- Notes stay plain Markdown. New syntax is text that other apps show as it is.

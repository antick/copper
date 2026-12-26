# Tasks

Numbers in brackets refer to the agreed list. Each task includes its tests, preview mock and hotkey entry where it applies.

## 1. Reading mode

- [x] 1.1 Render wiki links, highlights, comments, block ids, sized embeds and safe tags [1, 2, 3], verified by `render.test.ts`
- [x] 1.2 Keep the section, tint changes and move to a change off screen [4, 5, 6], verified by reader tests
- [x] 1.3 Find with all matches, count and both directions [7], verified by reader tests
- [x] 1.4 Shared diagrams with theme colors, errors, copy and code switch [8, 9, 10], verified by tests and in Chromium
- [x] 1.5 Copy images, fade wide content, line numbers [11, 12, 16], verified by reader tests
- [x] 1.6 Text size keys, heading keys, properties in single files [13, 14, 15], verified by reader tests

## 2. Editor

- [x] 2.1 Live formulas and diagrams that keep the last drawing [17, 18, 19], verified by extension tests
- [x] 2.2 Table cell editing and structure menu [20, 21], verified by `table-edit` and extension tests
- [x] 2.3 Slash menu entries, footnotes, formula suggestions and pairs [22, 23, 24, 25], verified by extension tests
- [x] 2.4 Contents block in the editor, reader and exports [26], verified by tests of each
- [x] 2.5 Word count, spell check, formatted copy and text direction [27, 28, 29, 30], verified by tests and in Electron

## 3. Links and properties

- [ ] 3.1 Embeds of notes, sections and paragraphs [31], verified by resolver and render tests
- [ ] 3.2 Paragraph search and links with block ids [32], verified by native and completion tests
- [ ] 3.3 Map around a note and of the Vault [33, 34], verified by native, layout and view tests
- [ ] 3.4 Properties page and rename with undo [35], verified by native and view tests
- [ ] 3.5 Unused images [36], verified by native and view tests

## 4. Tabs and search

- [ ] 4.1 Recent tab switcher and folder names on tabs [37, 38], verified by reducer and view tests
- [ ] 4.2 Reopen, middle button, close others and to the right [39, 40, 41], verified by reducer and strip tests
- [ ] 4.3 Choose where quick open puts a note [42], verified by menu tests
- [ ] 4.4 Exact options, several results and words on boards [43, 44, 45], verified by native and view tests

## 5. Calculations

- [ ] 5.1 Extend the grammar with names, percentages, short numbers, rates and bases [51, 52, 53, 54, 55], verified by `calculate.test.ts`
- [ ] 5.2 Calculation block with answers, marked line, copy, total and lines above [46, 47, 48, 49, 50], verified by extension and render tests
- [ ] 5.3 Name suggestions, currency rates and questions [56, 57, 58], verified by extension and native tests

## 6. Focus

- [ ] 6.1 Plans, editor and timer steps [59, 60, 64], verified by model and view tests
- [ ] 6.2 Automatic starts, notifications and sounds [61, 62, 63], verified by model and provider tests

## 7. Boards

- [ ] 7.1 Copy, paste, duplicate and snapping [65, 66], verified by board tests
- [ ] 7.2 Export, copy as image and mind map keys [67, 68, 69], verified by board tests and in Chromium

## 8. PDF reader and app

- [ ] 8.1 Contents, fit page and passwords [70, 71, 72], verified by reader tests
- [ ] 8.2 Area highlights [73], verified by reader and highlight tests
- [ ] 8.3 What is new and accent color [74, 75], verified by settings and theme tests

## 9. Integration

- [ ] 9.1 Run all tests, type checks, Biome, builds and `specs:check`
- [ ] 9.2 Check the main flows in the Electron app in a light and a dark theme
- [ ] 9.3 Update CHANGELOG, docs, evidence and inventory, and sync the specs

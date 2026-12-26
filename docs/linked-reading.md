# Working across notes

## Look up a passage

Hover over a link in the editor. Choose **Pin preview** to keep an excerpt on screen. In Markdown table source, escape the alias separator as in `[[Plan#budget-1\|costs]]`. This link previews the second Budget heading. Move the pin by its handle, resize from the corner, or choose **Open to the side** to work in the linked note. A pin keeps its excerpt and position when you move or rename the note or its folder in Copper. Opening it follows the current path, including after Undo. Moving the destination to Trash closes the pin.

In Vault search, move with the arrow keys and press Space to preview. Ctrl+Space also works while typing. Enter opens the result. Ctrl+Enter or Cmd+Enter pins the note as a tab. Click a result to leave the list open. Double-click to pin it and close search. Press Back once to return to your previous position. Escape dismisses the preview first. Reading mode follows matches in the Markdown source and ignores reader controls. Within a table row it prefers a cell containing the full phrase. Searching for an equation label reveals the equation even inside a folded section. Copper matches word prefixes and ignores Latin accents, so searching for `cafe` finds Café. For a multiword search, Copper looks for the phrase and then a matching term. Standalone hyphens and underscores are skipped when looking for a term.

Results list every matching line below its note, with the heading and line number. Notes with many matches show the first three and a count. Choose the count to see up to 1,000 of them. Choose a line to open the note there. Words on boards are found too, and the board opens at that card. The buttons in the search field match case, whole words or a regular expression. These options also tell accents apart. Copper explains an expression that is not valid, and stops one that takes longer than two seconds.

The **Related to** list in Properties shows the source section and excerpt for indexed wiki links. Backlinks and rename review skip inline, fenced and indented code examples, including inline code in table cells. When multiple notes share a filename, Copper prefers the exact Vault path. For example, `[[Work/Plan]]` opens `Work/Plan.md` even when `A/Work/Plan.md` also exists. Within each path priority, Copper prefers the spelling you used. On a case-sensitive disk, `[[Work/Plan]]` and `[[Work/plan]]` can point to different files. If only one exists, either spelling works. Previews, backlink counts and rename review use the same rule. Each citation shows its line and column. Opening a long link selects it in full even if the excerpt shows only part of it. When a line repeats a link, open the highlighted occurrence to select that link in the editor. In the editor outline, a number beside a heading lists references to that section. When you edit links in another pane, the count and Related to list refresh after indexing. If two headings say “Budget”, even with emphasis, inline links or reference-style links, a link to `#budget-1` points to the second one in editing mode, reading mode and pinned previews. A link to `#Budget` selects the first visible Budget heading, even when its text is a Markdown link. A divider directly after a display equation leaves the current section unchanged. Copper expands emoji shortcodes and uses inline math source when numbering sections. Quoted and underlined headings count toward section numbers and appear as source sections in backlinks. Task board columns do not. A preview can start at a linked heading anywhere in a long note. Use Back and Forward to revisit reading positions, including search matches within the same note. Back also remembers which note you visited in a split pane. Changes to text or layout can shift those positions.

Right-click a section in the editor and choose **Copy link to this heading** to link to that occurrence. For example, the second Budget section in Plan gets `[[Plan#budget-1]]`. In reading mode, `[Go to budget](#Budget)` opens the first matching heading and expands its folded parents. Exact IDs take priority.

## Organize and read

Hold Ctrl and press Tab to see your open tabs, last used first. Press Tab again to move on, and release Ctrl to open the chosen one. Escape stays where you are. Notes that you pass are not loaded. Tabs with the same file name show their folder.

Close a tab with the middle mouse button. A tab's context menu also closes the others or the ones to the right. **Reopen closed tab** in the command palette brings tabs back at their place, the last one first. In Quick open, Enter opens a note in the usual tab, Ctrl+Enter or Cmd+Enter in a new tab, and Alt+Enter to the side.

Right-click a Notes tab and choose **New tab group**. Name it and pick a color. Other tabs in that pane can join from their context menu. Click a group name to collapse or expand it. The active tab stays visible. Drag a tab within its group to reorder it. Moving it past another group moves its whole group. Copper saves groups in the Vault session.

When another app changes the file you read, Copper keeps your place and marks what changed for a moment. It goes to a single change that is off screen. Ctrl or Cmd with plus, minus and zero changes only the text size.

In reading mode, use the disclosure controls beside headings or collapse and expand all sections from the outline. **Find** opens the folded sections containing the match and leaves unrelated sections folded. Numbered equations support labels and local references.

```md
$$
t = d / v \label{eq:time}
$$

See \eqref{eq:time} for the travel time.
```

Hover or focus a reference to inspect the equation. Follow it to reveal the target, including inside a folded section.

## Annotate and review

Select text and choose **Annotate selection** from the context menu. Use **Annotations** to edit or remove a comment, or turn it into a task. Converting removes the annotation after creating the task. When you reorder sections, annotations move with their passages. A selection crossing a moved section boundary is marked stale. Annotations stay in local storage on this device and do not travel with Markdown files.

When you rename or move a note or folder in Copper, its annotations follow it. If the destination already has local annotations, Copper saves those older records separately on this device and names the affected paths in the notice. There is no in-app restore for these backups.

If the Assistant is configured, choose which additional notes to include before selecting **Review with AI**. If Copper cannot read another note’s annotations, it names that note and leaves the others available for selection. Each request sends a note title, a marked passage and its instruction to the configured provider. Check each suggestion, then accept or reject it. Use **Open to review** to accept edits in another note. If that note is open in reading mode, Copper switches its pane to editing and shows the suggestion. Accepted changes use the editor's ordinary save and undo. Moving a note or folder to Trash clears its local annotations and suggestions, even if you later restore it. Pending suggestions last only until the window closes. Copper checks each passage before sending it and skips any that changed or lost their annotation while waiting.

## Rename and export

Review affected files and link changes when renaming or moving a note or folder. If the reviewed files change, start again. Use **Undo** in the rename notice immediately to reverse the last operation. Copper checks for later edits before restoring the original text. Check any warnings about links it could not update or boards and PDF companion notes it could not inspect.

Right-click a folder and choose **Export notes**. Select the notes to combine and choose HTML or PDF. The document includes a linked table of contents. Heading links keep their original destinations even when an alias or folder path shortens to the same text as another heading. Local heading links, footnote citations and return links stay within their original note, even when several notes use the same names. Check the selection and any local drafts before sharing.

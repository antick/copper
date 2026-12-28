# Tasks

Issues and projects are Markdown files in your Vault, under `.copper/tasks`.

## Add an issue

Press `C` or choose **New issue**. Copper reads these at the end of the title and shows what it read before you save. Click the cross of a value to keep its words in the title.

| You type | Copper reads |
| --- | --- |
| `friday`, `Jan 5`, `2027-01-05` | Due date |
| `plan monday` | Planned day |
| `!` to `!!!!` | Priority, from low to urgent |
| `#work` | Label |
| `::Garden plan` | A project that exists |
| `~45m`, `~1h30m` | Estimate |
| `every 2 weeks` | Repeat |

**Quick capture** reads the same from the first line of an issue.

## Plan

**Planned** is the day you want to work on an issue. **Due** is the day it has to be done. A plan that you missed counts as today and says which day it was. It never looks overdue. Right-click an issue and choose **Plan for** to plan it quickly.

## Repeat

Choose **Repeat** in an issue. When you finish it, Copper adds the next one with new dates and an unticked checklist. The repeat can also count from the day you finish. Canceling an issue adds nothing.

The rule is text in the file, such as `repeat: every month on the last day`. Copper reads:

- `every day`, `every 3 weeks`, `every other month`, `every year`
- `every weekday`, `every friday`, `every 2 weeks on monday, thursday`
- `every month on the 15th`, `every month on the last day`
- any of these with `when done` at the end

A to-do in a note uses the same words: `- [ ] Water the plants [due:: 2026-12-28] [repeat:: every week]`. When you check it, the next one stands above it. You can also choose the repeat from the menu of a to-do in **To-dos**.

## Sub-issues and blockers

In an issue, choose a parent, add sub-issues, or add issues that block it. The list shows sub-issues below their parent with a count of finished ones. Use the arrow, or the left and right arrow keys, to fold them. A red sign marks an issue that waits for an open one. Copper refuses loops.

## Filter and save views

**Filter** narrows the list by status, priority, label, project, due date and plan. **Ready now** leaves only work that you can start: nothing blocks it, no program has it, and it is not in the backlog or in review.

**Save view** keeps the filters, order and grouping under **Pinned** in the sidebar. Right-click a view to rename, move or remove it.

## Review projects

Choose the calendar sign beside **Projects**. Set how often you want to look at each project. When a review is due, Copper shows its open, ready and blocked issues, and tells you when no issue is ready. **Reviewed** sets the next day.

## History

An issue shows who changed its status, dates, priority and links, and when. The lines are in `.copper/tasks/activity`. If two computers change the same issue before they sync with Git, the history has the changes of both.

## AI tools

A program that you allow can list, change and claim issues. See [Assistant](assistant.md#other-ai-apps) and [Command line](command-line.md#issues).

**Waiting on you** lists its questions and finished work. A number on the Tasks icon shows how many there are. Your answer becomes a comment, and the issue goes back. **Release** takes an issue back from a program.

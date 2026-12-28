# Calendar

**Calendar** in the left bar shows everything with a date: events, issues and to-dos that are due, time blocks from Focus and Journal entries. Hide what you don't need under **Show**.

## Today

**Today** has your events and time blocks, work that is due or overdue, the next seven days and the notes you changed last. Check an issue or a to-do to finish it. **Today's note** opens your daily note.

Some sections show up only when they have something for you:

- **Waiting on you**: questions and finished work from AI tools.
- **Planned**: issues you planned for today or for a day that passed. An issue that is also due, or waits on you, shows only there.
- **To review**: notes that come back today. See [writing.md](writing.md#review-notes).
- **Projects to review**: projects whose next look is due.

Open **Customize** to hide sections and to change their order. Drag a section, or use the arrow keys on its handle. Each Vault keeps its own arrangement.

### Habits

Choose **Add a habit…** on Today. A habit can be for every day, for some weekdays, for a number of times in a week or for every few days. Click it to check in. Click it again to take that back.

Each habit shows its last seven days and its streak. A day off does not end a streak, and today counts only when it is done. **Manage habits…** renames, orders, archives and deletes habits, and corrects earlier days. An archived habit keeps its days.

Copper saves habits in `.copper/habits.json` in your Vault. If another program changed the file, Copper keeps that version and shows it. If two computers change the file before they sync with Git, Copper joins both changes.

## Week and month

- Double-click a day or a time to add an event.
- Drag an item to another day. In the week, drag an event or a time block to another time.
- With the keyboard, select an item and press `Alt` with an arrow key.
- Click an item to open it.

A date that you change here changes in the file of the item. A to-do keeps its line and gets a new `[due:: …]`. A Journal entry keeps its day.

## Events

Events are saved in `Calendar/Events.ics` in your Vault. Other calendar apps can open this file. Copper shows every `.ics` file in the folder, each with its own color, and keeps lines that it does not know. With several calendars, choose where a new event goes. Change the folder in **Settings → Workspace**.

An event can take whole days, repeat, have a reminder and hold notes. Write `[[Plan]]` in its notes to link to a note. **New note for it** creates a note that belongs to the event. The note keeps the id of the event as a property, so you can move and rename it.

When you change one event of a series, choose **Only this event** or **All events of the series**. Dragging moves only the one you drag.

## Import and export

**Import a calendar…** copies an `.ics` file into the Vault. When you import a newer copy with the same name, its events are updated. **Export the calendar…** saves all events in one file.

Times from other programs are shown in your own time zone. When a file does not explain its time zone, the event says so.

Copper does not follow a calendar on the internet. Import the file again to see changes.

## Reminders

An event reminds you at the time you choose for it. In **Settings → Workspace** you can turn this off, and set a time of day for one notification about work that is due.

Copper must be running. **Start with the computer** keeps it ready without a window. After a short sleep of the computer, a reminder that is less than one hour late still shows.

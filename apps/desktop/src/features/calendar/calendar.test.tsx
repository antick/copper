import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createEvent,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { CalendarWorkspace } from "@/features/calendar/calendar-workspace";
import {
  type CalendarItem,
  calendarItems,
  droppedAt,
  itemsByDay,
  monthOf,
  moveMonth,
  placeTimes,
} from "@/features/calendar/items";
import { MonthView } from "@/features/calendar/month-view";
import { WeekView } from "@/features/calendar/week-view";
import { dispatchPreviewTool } from "@/preview/preview-vault-tools";
import {
  addEvent,
  type CalendarEvent,
  eventsBetween,
  joinRepeat,
  splitRepeat,
} from "../../../shared/calendar";
import { localDay } from "../../../shared/local-day";

const event = (
  title: string,
  start: string,
  end: string,
  change: Partial<CalendarEvent> = {},
): CalendarEvent => ({
  title,
  start,
  end,
  repeat: null,
  place: "",
  notes: "",
  remind: null,
  file: "Calendar/Events.ics",
  uid: title,
  occurrence: null,
  ...change,
});
const names = (list?: readonly CalendarItem[]) =>
  list?.map(({ title }) => title);

describe("calendar items", () => {
  it("shows an event on each of its days, but not on the day it ends at midnight", () => {
    const items = calendarItems({
      events: [
        event("Trip", "2026-12-29", "2026-12-30"),
        event("Party", "2026-12-28T20:00", "2026-12-29T00:00"),
      ],
    });
    const days = itemsByDay(items, ["2026-12-28", "2026-12-29", "2026-12-30"]);
    expect(names(days.get("2026-12-28"))).toEqual(["Party"]);
    expect(names(days.get("2026-12-29"))).toEqual(["Trip"]);
    expect(names(days.get("2026-12-30"))).toEqual(["Trip"]);
  });

  it("keeps the time and the length when an item goes to another day", () => {
    const timed = { start: "2026-12-28T09:15", end: "2026-12-28T10:00" };
    expect(droppedAt(timed, "2026-12-31")).toEqual({
      start: "2026-12-31T09:15",
      end: "2026-12-31T10:00",
    });
    expect(droppedAt(timed, "2026-12-28T14:00").end).toBe("2026-12-28T14:45");
    expect(
      droppedAt({ start: "2026-12-28", end: "2026-12-29" }, "2027-01-01"),
    ).toEqual({ start: "2027-01-01", end: "2027-01-02" });
  });

  it("puts events beside each other only where they overlap", () => {
    const items = calendarItems({
      events: [
        event("A", "2026-12-28T09:00", "2026-12-28T11:00"),
        event("B", "2026-12-28T10:00", "2026-12-28T12:00"),
        event("C", "2026-12-28T11:00", "2026-12-28T12:00"),
        event("D", "2026-12-28T13:00", "2026-12-28T14:00"),
      ],
    });
    expect(
      placeTimes(items, "2026-12-28").map(({ item, column, columns }) => [
        item.title,
        column,
        columns,
      ]),
    ).toEqual([
      ["A", 0, 2],
      ["B", 1, 2],
      ["C", 0, 2],
      ["D", 0, 1],
    ]);
  });

  it("makes whole weeks for a month and stays in short months", () => {
    const days = monthOf("2026-02-14");
    expect(days).toHaveLength(28);
    expect(days[0]).toBe("2026-02-01");
    expect(monthOf("2026-08-01")).toHaveLength(42);
    expect(moveMonth("2026-01-31", 1)).toBe("2026-02-28");
  });

  it("keeps the last day of a series apart from its rule", () => {
    const repeat = joinRepeat("FREQ=DAILY;COUNT=4", "2026-12-30", false);
    expect(splitRepeat(repeat)).toEqual({
      rule: "FREQ=DAILY",
      until: "2026-12-30",
    });
    const source = addEvent("", "a", {
      ...event("Walk", "2026-12-28T23:00", "2026-12-28T23:30"),
      repeat,
    });
    expect(
      eventsBetween(source, "a.ics", "2026-12-01", "2027-01-30"),
    ).toHaveLength(3);
  });
});

describe("dragging", () => {
  const nothing = () => undefined;
  const views = { today: "2026-12-01", onOpen: nothing, onAdd: nothing };
  /** Drags a part of the only item, held 5 pixels below its top. */
  function drag(part: Element | null, to: Element | null, y = 0) {
    const item = part?.querySelector("[data-item]");
    if (!item || !to) throw new Error("nothing to drag");
    const data = new Map<string, string>();
    const dataTransfer = {
      setData: (type: string, text: string) => data.set(type, text),
      getData: (type: string) => data.get(type) ?? "",
      types: [],
    };
    // jsdom has no drag events with a place, so it is put in by hand.
    for (const [target, event, clientY] of [
      [item, createEvent.dragStart(item, { dataTransfer }), 5],
      [to, createEvent.drop(to, { dataTransfer }), y + 5],
    ] as const) {
      Object.defineProperty(event, "clientY", { value: clientY });
      fireEvent(target, event);
    }
  }

  it("moves a long event as far as the part that was dragged, in the month", () => {
    const [trip] = calendarItems({
      events: [event("Trip", "2026-12-08", "2026-12-10")],
    });
    if (!trip) throw new Error("no item");
    const onMove = vi.fn();
    const { container } = render(
      <MonthView
        {...views}
        day="2026-12-08"
        items={[trip]}
        onDay={nothing}
        onOpenDay={nothing}
        onMove={onMove}
      />,
    );
    const at = (day: string) => container.querySelector(`[data-day="${day}"]`);
    drag(at("2026-12-10"), at("2026-12-11"));
    expect(onMove).toHaveBeenLastCalledWith(trip, "2026-12-09");
    drag(at("2026-12-10"), at("2026-12-10"));
    expect(onMove).toHaveBeenLastCalledWith(trip, "2026-12-08");
    drag(at("2026-12-08"), at("2026-12-07"));
    expect(onMove).toHaveBeenLastCalledWith(trip, "2026-12-07");
  });

  it("moves an event that passes midnight by its second part, in the week", () => {
    const [party] = calendarItems({
      events: [event("Party", "2026-12-08T22:10", "2026-12-09T02:00")],
    });
    if (!party) throw new Error("no item");
    const onMove = vi.fn();
    const { container } = render(
      <WeekView
        {...views}
        days={["2026-12-08", "2026-12-09"]}
        items={[party]}
        onMove={onMove}
      />,
    );
    const [first = null, second = null] = container.querySelectorAll(
      ".copper-calendar-column",
    );
    // An hour is 44 pixels high.
    drag(second, second, 44);
    expect(onMove).toHaveBeenLastCalledWith(party, "2026-12-08T23:10");
    drag(second, second);
    expect(onMove).toHaveBeenLastCalledWith(party, "2026-12-08T22:10");
    drag(first, second, 44);
    expect(onMove).toHaveBeenLastCalledWith(party, "2026-12-09T01:00");
    const heads = container.querySelectorAll(
      ".copper-calendar-week-head > div",
    );
    drag(second, heads[0] ?? null);
    expect(onMove).toHaveBeenLastCalledWith(party, "2026-12-07");
  });
});

describe("CalendarWorkspace", () => {
  const vaultId = "a".repeat(64);
  const files = new Map<string, string>();
  const invoke = vi.fn(async (command: string, args: object) => {
    const answer = dispatchPreviewTool(
      command,
      args as Record<string, unknown>,
      files,
      new Map(),
    );
    return typeof answer === "symbol" ? [] : answer;
  });
  const props = {
    vaultId,
    collapsed: false,
    toggle: vi.fn(),
    recent: [{ path: "Plan.md", title: "Plan" }],
    onOpenNote: vi.fn(),
    onOpenLink: vi.fn(() => true),
    onOpenIssue: vi.fn(),
    onDailyNote: vi.fn(),
  };
  beforeEach(() => {
    localStorage.clear();
    files.clear();
    vi.clearAllMocks();
    window.copperDesktop = {
      invoke,
      on: () => () => undefined,
    } as unknown as typeof window.copperDesktop;
  });
  const show = () =>
    render(
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <TooltipProvider>
          <CalendarWorkspace {...props} />
        </TooltipProvider>
      </QueryClientProvider>,
    );

  it("adds an event, shows it and deletes it", async () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Month" }));
    fireEvent.click(screen.getByRole("button", { name: "New event" }));
    fireEvent.click(screen.getByRole("button", { name: "Add event" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Give the event a name.",
    );
    fireEvent.change(screen.getByRole("textbox", { name: "Name" }), {
      target: { value: "Dentist" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add event" }));
    const item = await screen.findByRole("button", { name: /Event: Dentist/ });
    expect(files.get("Calendar/Events.ics")).toContain("SUMMARY:Dentist");

    // Alt and an arrow move it, for people who don't drag.
    const start = /DTSTART:(\S+)/;
    const before = start.exec(files.get("Calendar/Events.ics") ?? "")?.[1];
    fireEvent.keyDown(item, { key: "ArrowLeft", altKey: true });
    await waitFor(() =>
      expect(start.exec(files.get("Calendar/Events.ics") ?? "")?.[1]).not.toBe(
        before,
      ),
    );
    await waitFor(() => expect(item).not.toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /Event: Dentist/ }));
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: /Event: Dentist/ }),
      ).toBeNull(),
    );
  });

  it("offers all dates of a series that has no rule", async () => {
    const start = `${localDay().replaceAll("-", "")}T100000`;
    files.set(
      "Calendar/Events.ics",
      `BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:a\nSUMMARY:Class\nDTSTART:${start}\nRDATE:20300101T100000\nEND:VEVENT\nEND:VCALENDAR\n`,
    );
    show();
    fireEvent.click(await screen.findByRole("button", { name: /Class/ }));
    expect(
      screen.getByRole("radio", { name: "All events of the series" }),
    ).not.toBeChecked();
  });

  it("saves in the calendar that the dialog shows", async () => {
    const other = addEvent(
      "",
      "b",
      event("Birthday", "2020-01-01", "2020-01-01"),
    );
    files.set("Calendar/Birthdays.ics", other);
    files.set(
      "Calendar/Events.ics",
      addEvent("", "a", event("Old", "2020-01-01", "2020-01-01")),
    );
    show();
    const add = async (name: string, calendar?: string) => {
      const [open] = screen.getAllByRole("button", { name: "New event" });
      fireEvent.click(open as HTMLElement);
      const pick = await screen.findByRole("combobox", { name: "Calendar" });
      expect(pick).toHaveValue("Calendar/Events.ics");
      if (calendar) fireEvent.change(pick, { target: { value: calendar } });
      fireEvent.change(screen.getByRole("textbox", { name: "Name" }), {
        target: { value: name },
      });
      fireEvent.click(screen.getByRole("button", { name: "Add event" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    };
    await waitFor(() => expect(invoke).toHaveBeenCalled());
    await add("Dentist");
    expect(files.get("Calendar/Events.ics")).toContain("SUMMARY:Dentist");
    expect(files.get("Calendar/Birthdays.ics")).toBe(other);
    await add("Mina", "Calendar/Birthdays.ics");
    expect(files.get("Calendar/Birthdays.ics")).toContain("SUMMARY:Mina");
  });

  it("makes a note for each of two events with one name on one day", async () => {
    const day = localDay();
    const one = addEvent("", "a", event("Standup", day, day));
    files.set(
      "Calendar/Events.ics",
      addEvent(one, "b", event("Standup", day, day)),
    );
    const made = new Map<string, string>();
    window.copperDesktop = {
      invoke: async (command: string, args: Record<string, string>) => {
        if (command === "vault_tree")
          return {
            path: "",
            kind: "folder",
            children: [...made.keys()].map((path) => ({ path, kind: "file" })),
          };
        if (command === "create_file") {
          const path = args.path ?? "";
          if (made.has(path)) throw new Error("File already exists");
          made.set(path, args.contents ?? "");
          return path;
        }
        return invoke(command, args);
      },
      on: () => () => undefined,
    } as unknown as typeof window.copperDesktop;
    show();
    for (const at of [0, 1]) {
      const items = await screen.findAllByRole("button", {
        name: /Event: Standup/,
      });
      fireEvent.click(items[at] as HTMLElement);
      const open = screen.getByRole("button", { name: "New note for it" });
      fireEvent.click(open);
      fireEvent.click(open);
      await waitFor(() =>
        expect(props.onOpenNote).toHaveBeenCalledTimes(at + 1),
      );
    }
    expect([...made.keys()]).toEqual([
      `Calendar/${day} Standup.md`,
      `Calendar/${day} Standup 2.md`,
    ]);
    const ids = [...made.values()].map((text) => /event: (.*)/.exec(text)?.[1]);
    expect(ids.sort()).toEqual(['"a"', '"b"']);
  });

  it("says when a time zone has no meaning", async () => {
    const day = localDay().replaceAll("-", "");
    files.set(
      "Calendar/Events.ics",
      `BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:a\nSUMMARY:Launch\nDTSTART;TZID=Moon Base Time:${day}T090000\nEND:VEVENT\nEND:VCALENDAR\n`,
    );
    show();
    fireEvent.click(
      await screen.findByRole("button", { name: /Event: Launch/ }),
    );
    expect(
      await screen.findByText(/doesn’t explain the time zone “Moon Base Time”/),
    ).toBeVisible();
  });

  it("moves one event of a series, and hides a kind", async () => {
    const today = localDay();
    files.set(
      "Calendar/Events.ics",
      addEvent("", "a", {
        ...event("Walk", today, today),
        repeat: "FREQ=DAILY;COUNT=3",
      }),
    );
    show();
    const schedule = await screen.findAllByRole("button", {
      name: /Event: Walk/,
    });
    expect(schedule).toHaveLength(3);
    const [walk] = schedule;
    if (!walk) throw new Error("no event");
    fireEvent.keyDown(walk, { key: "ArrowRight", altKey: true });
    await waitFor(() =>
      expect(files.get("Calendar/Events.ics")).toContain("RECURRENCE-ID"),
    );
    fireEvent.click(screen.getByRole("checkbox", { name: "Events" }));
    expect(screen.queryByRole("button", { name: /Event: Walk/ })).toBeNull();
    expect(screen.getByText("Nothing is due.", { exact: false })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Plan" }));
    expect(props.onOpenNote).toHaveBeenCalledWith("Plan.md");
  });
});

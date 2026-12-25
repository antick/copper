import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { JournalCalendar } from "@/features/journal/journal-calendar";
import {
  filterJournalEntries,
  monthDays,
} from "@/features/journal/journal-model";
import type { JournalEntry } from "@/lib/copper/journal";
import { normalizeJournalTarget } from "@/lib/copper/settings";

it("opens a day and moves between days and months with the keyboard", async () => {
  const user = userEvent.setup();
  const open = vi.fn();
  render(
    <JournalCalendar
      today="2026-12-31"
      perDay={new Map([["2026-12-30", 2]])}
      onOpenDay={open}
    />,
  );
  await user.click(
    screen.getByRole("button", {
      name: "Wednesday, December 30, 2026, 2 entries",
    }),
  );
  expect(open).toHaveBeenCalledWith("2026-12-30");
  await user.keyboard("{ArrowRight}{ArrowRight}");
  expect(screen.getByRole("table", { name: "January 2027" })).toBeVisible();
  expect(
    screen.getByRole("button", { name: "Friday, January 1, 2027, no entries" }),
  ).toHaveFocus();
  await user.keyboard("{PageUp}");
  expect(screen.getByRole("table", { name: "December 2026" })).toBeVisible();
});

it("fills whole weeks around a month", () => {
  const days = monthDays(2026, 1);
  expect(days).toHaveLength(28);
  expect(days[0]?.day).toBe("2026-02-01");
  expect(monthDays(2026, 7)).toHaveLength(42);
});

it("filters entries by day and rejects impossible days", () => {
  const entry = (created: Date, archived = false) =>
    ({
      created: created.toISOString(),
      archived,
      body: "",
      tags: [],
    }) as unknown as JournalEntry;
  const entries = [
    entry(new Date(2026, 11, 30, 23, 59)),
    entry(new Date(2026, 11, 31, 0, 1)),
    entry(new Date(2026, 11, 30, 8), true),
  ];
  expect(
    filterJournalEntries(entries, { kind: "day", day: "2026-12-30" }, ""),
  ).toEqual([entries[0]]);
  expect(normalizeJournalTarget({ kind: "day", day: "2026-13-01" })).toBe(
    undefined,
  );
});

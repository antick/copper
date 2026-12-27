import { QueryClientProvider } from "@tanstack/react-query";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { queryClient } from "@/app/query-client";
import { NoticeBar } from "@/components/shell/notice";
import { TooltipProvider } from "@/components/ui/tooltip";
import { HabitsSection } from "@/features/habits/habits-section";
import type { Habit, HabitData } from "../../../shared/habits";

const vaultId = "a".repeat(64);
// A Monday.
const today = "2026-12-28";
let disk: { data: HabitData | null; revision: number };
let full = false;

const habit = (
  id: string,
  name: string,
  change: Partial<Habit> = {},
): Habit => ({
  id,
  name,
  rule: { kind: "daily" },
  done: [],
  ...change,
});
const put = (...habits: Habit[]) => {
  disk = { data: { version: 1, habits }, revision: disk.revision + 1 };
};
const saved = () => disk.data?.habits ?? [];

beforeEach(() => {
  queryClient.clear();
  vi.restoreAllMocks();
  disk = { data: null, revision: 0 };
  full = false;
  window.copperDesktop = {
    on: () => () => undefined,
    invoke: async (command: string, args: Record<string, string>) => {
      if (command === "load_habits")
        return {
          data: disk.data && structuredClone(disk.data),
          revision: String(disk.revision),
        };
      if (command === "save_habits") {
        if (full) throw new Error("The disk is full");
        if (args.revision !== String(disk.revision))
          throw Object.assign(new Error("changed"), {
            code: "vault_file_changed",
          });
        disk = {
          data: JSON.parse(args.raw ?? ""),
          revision: disk.revision + 1,
        };
        return String(disk.revision);
      }
      return null;
    },
  } as unknown as typeof window.copperDesktop;
});

const show = () =>
  render(
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <div className="copper-today">
          <HabitsSection vaultId={vaultId} today={today} />
        </div>
        <NoticeBar />
      </TooltipProvider>
    </QueryClientProvider>,
  );
const manage = async () =>
  fireEvent.click(
    await screen.findByRole("button", { name: "Manage habits…" }),
  );

it("checks a habit in, and a second click takes it back", async () => {
  put(habit("a", "Walk", { done: ["2026-12-26", "2026-12-27"] }));
  show();
  const walk = await screen.findByRole("button", { name: /^Walk/ });
  expect(walk).toHaveTextContent("2 day streak");
  expect(walk).toHaveTextContent("Done on 2 of the last 7 days");
  expect(walk).toHaveAttribute("aria-pressed", "false");
  fireEvent.click(walk);
  await waitFor(() => expect(walk).toHaveAttribute("aria-pressed", "true"));
  expect(walk).toHaveTextContent("3 day streak");
  expect(saved()[0]?.done).toContain(today);
  fireEvent.click(walk);
  await waitFor(() => expect(walk).toHaveAttribute("aria-pressed", "false"));
  expect(saved()[0]?.done).toEqual(["2026-12-26", "2026-12-27"]);
});

it("keeps what another computer added, and shows it", async () => {
  put(habit("a", "Walk"));
  show();
  const walk = await screen.findByRole("button", { name: /^Walk/ });
  put(habit("a", "Walk", { done: ["2026-12-27"] }), habit("b", "Read"));
  fireEvent.click(walk);
  expect(await screen.findByRole("button", { name: /^Read/ })).toBeVisible();
  expect(saved()[0]?.done).toEqual(["2026-12-27", today]);
});

it("looks at the file again when the window gets the focus", async () => {
  put(habit("a", "Walk"));
  show();
  await screen.findByRole("button", { name: /^Walk/ });
  put(habit("a", "Walk"), habit("b", "Read"));
  fireEvent.focus(window);
  expect(await screen.findByRole("button", { name: /^Read/ })).toBeVisible();
});

it("says when a check-in is not saved", async () => {
  put(habit("a", "Walk"));
  show();
  full = true;
  fireEvent.click(await screen.findByRole("button", { name: /^Walk/ }));
  expect(await screen.findByText(/The disk is full/)).toBeVisible();
  expect(screen.getByRole("button", { name: /^Walk/ })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
});

it("adds a first habit for chosen weekdays", async () => {
  show();
  fireEvent.click(await screen.findByRole("button", { name: "Add a habit…" }));
  const add = screen.getByRole("button", { name: "Add" });
  expect(add).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Name"), {
    target: { value: " Swim " },
  });
  fireEvent.change(screen.getByLabelText("How often"), {
    target: { value: "weekdays" },
  });
  for (const day of within(
    screen.getByRole("group", { name: "Weekdays" }),
  ).getAllByRole("checkbox", { checked: true }))
    fireEvent.click(day);
  // A habit needs a day.
  expect(add).toBeDisabled();
  fireEvent.click(screen.getByRole("checkbox", { name: "Mon" }));
  fireEvent.click(add);
  await waitFor(() => expect(saved()).toHaveLength(1));
  expect(saved()[0]).toMatchObject({
    name: "Swim",
    rule: { kind: "weekdays", days: [1] },
    done: [],
  });
});

it("refuses a number of times that no week has", async () => {
  put(habit("a", "Read", { rule: { kind: "weekly", times: 3 } }));
  show();
  await manage();
  fireEvent.click(screen.getByRole("button", { name: "Change Read" }));
  const times = screen.getByLabelText("Times a week");
  fireEvent.change(times, { target: { value: "8" } });
  expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  fireEvent.change(times, { target: { value: "5" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() =>
    expect(saved()[0]?.rule).toEqual({ kind: "weekly", times: 5 }),
  );
});

it("moves, archives and brings back a habit", async () => {
  put(habit("a", "Walk", { done: ["2026-12-27"] }), habit("b", "Read"));
  show();
  await manage();
  const handle = screen.getByRole("button", { name: "Move Walk" });
  handle.focus();
  fireEvent.keyDown(handle, { key: "ArrowDown" });
  await waitFor(() => expect(saved().map(({ id }) => id)).toEqual(["b", "a"]));
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Move Walk" })).toHaveFocus(),
  );
  expect(screen.getByText("Walk is number 2 of 2")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Archive Walk" }));
  await waitFor(() => expect(saved()[1]?.archived).toBe(true));
  expect(saved()[1]?.done).toEqual(["2026-12-27"]);
  expect(document.querySelectorAll(".copper-habit")).toHaveLength(1);
  fireEvent.click(
    await screen.findByRole("button", { name: "Use Walk again" }),
  );
  await waitFor(() =>
    expect(document.querySelectorAll(".copper-habit")).toHaveLength(2),
  );
});

it("asks before it deletes", async () => {
  put(habit("a", "Walk", { done: ["2026-12-27"] }));
  show();
  await manage();
  const ask = vi.spyOn(window, "confirm").mockReturnValueOnce(false);
  const remove = screen.getByRole("button", { name: "Delete Walk" });
  fireEvent.click(remove);
  expect(ask).toHaveBeenCalledWith(expect.stringContaining("its 1 day"));
  expect(saved()).toHaveLength(1);
  ask.mockReturnValueOnce(true);
  fireEvent.click(remove);
  await waitFor(() => expect(saved()).toHaveLength(0));
});

it("corrects earlier days, also in another month, but no later ones", async () => {
  put(habit("a", "Walk"));
  show();
  await manage();
  fireEvent.click(screen.getByRole("button", { name: "Change Walk" }));
  expect(
    screen.getByRole("button", { name: "Tuesday, December 29" }),
  ).toBeDisabled();
  const day = screen.getByRole("button", { name: "Saturday, December 26" });
  fireEvent.click(day);
  await waitFor(() => expect(saved()[0]?.done).toEqual(["2026-12-26"]));
  await waitFor(() => expect(day).toHaveAttribute("aria-pressed", "true"));
  fireEvent.keyDown(day, { key: "ArrowLeft" });
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: "Friday, December 25" }),
    ).toHaveFocus(),
  );
  fireEvent.click(screen.getByRole("button", { name: "Previous month" }));
  fireEvent.click(screen.getByRole("button", { name: "Monday, November 30" }));
  await waitFor(() =>
    expect(saved()[0]?.done).toEqual(["2026-11-30", "2026-12-26"]),
  );
});

import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { CommandMenu } from "@/components/ui/command-menu";
import { TooltipProvider } from "@/components/ui/tooltip";
import {
  type Entry,
  type FocusData,
  free,
  initial,
  parseFocus,
} from "../../../shared/focus";
import { FocusLink, JournalFocus } from "./links";
import { FocusProvider } from "./provider";
import { Insights } from "./reports";
import { FocusWorkspace } from "./workspace";

vi.mock("@/features/tasks/queries", () => ({
  useTaskIssues: () => ({ data: [] }),
  useTaskProjects: () => ({ data: [] }),
}));
vi.mock("@/features/search/queries", () => ({
  useNoteList: () => ({ data: [] }),
}));
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});
const row: Entry = {
  ...free,
  id: "first",
  at: new Date(2026, 5, 3, 10).getTime(),
  seconds: 3000,
  label: "First",
};
const click = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));
async function mount(data: FocusData = initial) {
  let disk = data;
  vi.spyOn(
    window.copperDesktop as NonNullable<typeof window.copperDesktop>,
    "invoke",
  ).mockImplementation(async (cmd, args) => {
    if (cmd === "load_focus") return { data, revision: "0" };
    if (cmd === "save_focus") {
      disk = parseFocus(String(args?.raw));
      return "1";
    }
    return true;
  });
  render(
    <TooltipProvider>
      <FocusProvider vaultId="demo" show={vi.fn()}>
        <FocusWorkspace vaultId="demo" collapsed={false} toggle={vi.fn()} />
        <FocusLink
          issue
          target={{
            key: "issue:AB-1",
            label: "Write",
            project: "Notes",
            projectId: "proj",
          }}
        />
        <JournalFocus />
      </FocusProvider>
    </TooltipProvider>,
  );
  await screen.findByRole("button", { name: "Timer" });
  return () => disk;
}
it("edits and removes only the selected same-minute entry", async () => {
  const disk = await mount({
    ...initial,
    sessions: [row, { ...row, id: "second", label: "Second" }],
  });
  click("History");
  const edits = screen.getAllByLabelText("Edit entry");
  fireEvent.click(edits[0]);
  fireEvent.change(screen.getByLabelText("Activity"), {
    target: { value: "Unsaved" },
  });
  fireEvent.click(edits[1]);
  expect(screen.getByLabelText("Activity")).toHaveValue("Second");
  fireEvent.change(screen.getByLabelText("Activity"), {
    target: { value: "Revised" },
  });
  click("Save");
  await waitFor(() =>
    expect(disk().sessions.map((e) => e.label)).toEqual(["First", "Revised"]),
  );
  fireEvent.click(screen.getAllByLabelText("Edit entry")[1]);
  click("Remove");
  await waitFor(() => expect(disk().sessions).toEqual([row]));
});
it.each(["Stopwatch", "Countdown"])(
  "uses the selected %s for a linked issue",
  async (mode) => {
    const disk = await mount();
    click(mode);
    click("History");
    click("Start focus session");
    await waitFor(() =>
      expect(disk().timer).toMatchObject({
        mode,
        projectId: "proj",
        key: "issue:AB-1",
      }),
    );
  },
);
it("repeats the block duration without replacing the default countdown", async () => {
  const disk = await mount({ ...initial, plans: [row] });
  const now = vi.spyOn(Date, "now").mockReturnValue(Date.now());
  click("Today");
  click("Start time block");
  expect(screen.getByRole("timer")).toHaveTextContent("50:00");
  now.mockReturnValue(Date.now() + 3000000);
  expect(
    await screen.findByText("Session saved", {}, { timeout: 2500 }),
  ).toBeVisible();
  await act(async () => {
    click("Start next");
  });
  expect(disk().countdown).toBe(30);
  expect(disk().timer?.limit).toBe(3000);
  expect(disk().sessions).toHaveLength(1);
});
it("combines a renamed project while separating namesakes and document time", () => {
  const issue = {
    ...row,
    key: "issue:1",
    at: Date.now() - 5000,
    projectId: "p",
    project: "Before",
  };
  render(
    <Insights
      entries={[
        issue,
        { ...issue, id: "b", project: "Notes", at: issue.at + 1 },
        { ...issue, id: "c", project: "Notes", projectId: "q", seconds: 900 },
        {
          ...row,
          id: "d",
          at: issue.at,
          key: "note:a",
          project: "Notes",
          seconds: 600,
        },
      ]}
    />,
  );
  expect(screen.getByText("Notes · Documents")).toBeVisible();
  expect(screen.getByText("Notes · p")).toBeVisible();
  expect(screen.getByText("Notes · q")).toBeVisible();
  expect(screen.queryByText("Before")).toBeNull();
  expect(
    screen
      .getAllByRole("progressbar", { name: /^Notes · / })
      .map((el) => el.getAttribute("value")),
  ).toEqual(["6000", "900", "600"]);
});
it("rolls Today and Journal over at local midnight", async () => {
  const at = new Date(2026, 5, 3, 23, 59, 59).getTime();
  vi.spyOn(Date, "now").mockReturnValue(at);
  await mount({ ...initial, journal: true, sessions: [{ ...row, at }] });
  click("Today");
  expect(screen.getAllByText("First").length).toBeGreaterThan(0);
  vi.mocked(Date.now).mockReturnValue(at + 2000);
  await waitFor(
    () => expect(screen.getByText(/Today’s focus · 0m/)).toBeInTheDocument(),
    { timeout: 2500 },
  );
  expect(screen.queryByText("First")).toBeNull();
});
it("keeps New note first and opens the timer through the registry", async () => {
  await mount();
  click("History");
  const view = render(
    <CommandMenu
      open
      canRenameFile={false}
      onClose={() =>
        view.rerender(
          <CommandMenu open={false} canRenameFile={false} onClose={vi.fn()} />,
        )
      }
    />,
  );
  const palette = within(screen.getByRole("dialog"));
  expect(palette.getAllByRole("option")[0]).toHaveTextContent("New note");
  fireEvent.click(palette.getByText("Open Focus timer"));
  expect(screen.getByRole("timer")).toBeVisible();
});

it("displays the same whole seconds the stopwatch saves", async () => {
  const disk = await mount();
  const now = vi.spyOn(Date, "now").mockReturnValue(10000);
  click("Stopwatch");
  click("Start");
  now.mockReturnValue(11250);
  click("Pause");
  expect(screen.getByRole("timer")).toHaveTextContent("00:01");
  click("Stop session");
  await waitFor(() => expect(disk().sessions[0]?.seconds).toBe(1));
});

it("allows a label edit on a 25-hour session without shortening it", async () => {
  const disk = await mount({
    ...initial,
    sessions: [{ ...row, seconds: 90000 }],
  });
  click("History");
  fireEvent.click(screen.getByLabelText("Edit entry"));
  fireEvent.change(screen.getByLabelText("Activity"), {
    target: { value: "Long session" },
  });
  click("Save");
  await waitFor(() =>
    expect(disk().sessions[0]).toMatchObject({
      label: "Long session",
      seconds: 90000,
    }),
  );
});

it("restores the saved estimate and explains invalid input", async () => {
  const disk = await mount({ ...initial, estimates: { "issue:AB-1": 30 } });
  const input = screen.getByRole("spinbutton", { name: /Estimate/ });
  fireEvent.change(input, { target: { value: "1500" } });
  fireEvent.blur(input);
  expect(input).toHaveValue(30);
  expect(screen.getByRole("alert")).toHaveTextContent("1440");
  fireEvent.change(input, { target: { value: "60" } });
  fireEvent.blur(input);
  expect(screen.queryByRole("alert")).toBeNull();
  await waitFor(() => expect(disk().estimates["issue:AB-1"]).toBe(60));
});

it.each([30, 90])(
  "renames a %s-second block without changing its duration",
  async (seconds) => {
    const disk = await mount({ ...initial, plans: [{ ...row, seconds }] });
    click("Today");
    fireEvent.click(screen.getByLabelText("Edit entry"));
    fireEvent.change(screen.getByLabelText("Activity"), {
      target: { value: "Renamed" },
    });
    click("Save");
    await waitFor(() =>
      expect(disk().plans[0]).toMatchObject({ label: "Renamed", seconds }),
    );
  },
);
it("shows the fourth Pomodoro's long break consistently", async () => {
  const disk = await mount({ ...initial, round: 3, long: 17 });
  const now = vi.spyOn(Date, "now").mockReturnValue(Date.now());
  click("Start");
  expect(screen.getByText("17 min break")).toBeVisible();
  now.mockReturnValue(Date.now() + 1500000);
  await screen.findByText("Take 17 min break", {}, { timeout: 2500 });
  expect(screen.getByText("17 min break")).toBeVisible();
  click("Take 17 min break");
  await waitFor(() => expect(disk().timer?.limit).toBe(1020));
});
it("ignores shared shortcut flags and keeps consent local to this Vault", async () => {
  const legacy = parseFocus(JSON.stringify({ ...initial, shortcut: true }));
  expect(legacy).not.toHaveProperty("shortcut");
  const disk = await mount(legacy);
  const invoke = vi.mocked(
    (window.copperDesktop as NonNullable<typeof window.copperDesktop>).invoke,
  );
  const shortcut = () =>
    invoke.mock.calls.filter(([cmd]) => cmd === "focus_desktop").at(-1)?.[1]
      ?.shortcut;
  expect(shortcut()).toBe(false);
  click("Settings");
  const toggle = screen.getByLabelText("Global start and pause shortcut");
  fireEvent.click(toggle);
  await waitFor(() => expect(shortcut()).toBe(true));
  expect(localStorage.getItem("copper:focus-shortcut:demo")).toBe("true");
  expect(disk()).not.toHaveProperty("shortcut");
  fireEvent.click(toggle);
  await waitFor(() => expect(shortcut()).toBe(false));
  localStorage.removeItem("copper:focus-shortcut:demo");
});

it("shows remaining seconds for individual blocks and sessions", async () => {
  await mount({
    ...initial,
    plans: [{ ...row, seconds: 90 }],
    sessions: [{ ...row, id: "recorded", seconds: 3719 }],
  });
  click("Today");
  expect(screen.getByText("1m 30s")).toBeVisible();
  click("History");
  expect(screen.getByText("1h 1m 59s")).toBeVisible();
});

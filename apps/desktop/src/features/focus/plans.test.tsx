import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import {
  type FocusData,
  initial,
  type Preset,
  parseFocus,
} from "../../../shared/focus";
import { FocusProvider } from "./provider";
import { FocusWorkspace } from "./workspace";

vi.mock("@/features/tasks/queries", () => ({
  useTaskIssues: () => ({ data: [] }),
  useTaskProjects: () => ({ data: [] }),
}));
vi.mock("@/features/search/queries", () => ({
  useNoteList: () => ({ data: [] }),
}));

let disk: FocusData;
const desktop = vi.fn();
beforeEach(() => {
  desktop.mockReset();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});
async function mount(data: Partial<FocusData>) {
  disk = { ...initial, ...data };
  vi.spyOn(
    window.copperDesktop as NonNullable<typeof window.copperDesktop>,
    "invoke",
  ).mockImplementation(async (cmd, args) => {
    if (cmd === "load_focus") return { data: disk, revision: "0" };
    if (cmd === "save_focus") {
      disk = parseFocus(String(args?.raw));
      return "1";
    }
    if (cmd === "focus_desktop") desktop(args);
    return true;
  });
  render(
    <TooltipProvider>
      <FocusProvider vaultId="demo" show={vi.fn()}>
        <FocusWorkspace vaultId="demo" collapsed={false} toggle={vi.fn()} />
      </FocusProvider>
    </TooltipProvider>,
  );
  await screen.findByRole("button", { name: "Settings" });
}
const PLAN: Preset = {
  id: "p",
  name: "Deep work",
  steps: [
    { kind: "focus", minutes: 50 },
    { kind: "break", minutes: 10 },
    { kind: "focus", minutes: 25 },
  ],
};

it("edits, reorders, duplicates and deletes a plan", async () => {
  const user = userEvent.setup();
  await mount({ presets: [PLAN], preset: "p" });
  await user.click(screen.getByRole("button", { name: "Settings" }));
  const plan = within(screen.getByRole("group", { name: "Deep work" }));
  const minutes = plan.getByLabelText("Step 2 minutes");
  await user.clear(minutes);
  await user.type(minutes, "15");
  await user.tab();
  plan.getByRole("button", { name: /Move step 2/ }).focus();
  await user.keyboard("{Alt>}{ArrowDown}{/Alt}");
  expect(disk.presets?.[0].steps).toEqual([
    { kind: "focus", minutes: 50 },
    { kind: "focus", minutes: 25 },
    { kind: "break", minutes: 15 },
  ]);
  await user.click(plan.getByRole("button", { name: "Duplicate Deep work" }));
  expect(disk.presets?.map(({ name }) => name)).toEqual([
    "Deep work",
    "Deep work copy",
  ]);
  await user.click(plan.getByRole("button", { name: "Delete Deep work" }));
  expect(disk.presets).toHaveLength(1);
  expect(disk.preset).toBeUndefined();
});

it("shows the steps, names the next one and starts it", async () => {
  vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
  vi.setSystemTime(1_700_000_000_000);
  await mount({ presets: [PLAN], preset: "p" });
  const steps = () =>
    within(
      screen.getByRole("list", { name: "Steps of Deep work" }),
    ).getAllByRole("listitem");
  expect(steps()[0]).toHaveAttribute("aria-current", "step");
  fireEvent.click(screen.getByRole("button", { name: "Start" }));
  await act(async () => {
    vi.advanceTimersByTime(50 * 60_000 + 1000);
  });
  expect(desktop).toHaveBeenCalledWith(
    expect.objectContaining({
      event: "done",
      body: "Focus done. Next: a break of 10 minutes.",
    }),
  );
  expect(steps()[0]).toHaveTextContent("Focus, 50 min, done");
  expect(steps()[1]).toHaveTextContent("Break, 10 min, next");
  fireEvent.click(screen.getByRole("button", { name: "Take 10 min break" }));
  expect(steps()[1]).toHaveTextContent("Break, 10 min, now");
  expect(screen.getByRole("timer")).toHaveTextContent("10:00");
});

it("goes on with the plan after a step is ended early", async () => {
  await mount({ presets: [PLAN], preset: "p" });
  const press = (name: string) =>
    fireEvent.click(screen.getByRole("button", { name }));
  press("Start");
  press("Stop session");
  press("Take 10 min break");
  press("Stop session");
  expect(screen.getByRole("timer")).toHaveTextContent("25:00");
  press("Start");
  await vi.waitFor(() =>
    expect(disk.timer?.step).toEqual({ preset: "p", index: 2 }),
  );
  press("Stop session");
  press("Start plan again");
  press("Stop session");
  // Another mode has nothing to do with the plan.
  press("Stopwatch");
  press("Start");
  await vi.waitFor(() => expect(disk.timer?.mode).toBe("Stopwatch"));
  press("Stop session");
  press("Pomodoro");
  press("Start");
  press("Stop session");
  press("Take 10 min break");
  press("Stop session");
  press("Start");
  press("Stop session");
  expect(screen.getByText("Plan complete")).toBeVisible();
  press("Start plan again");
  await vi.waitFor(() =>
    expect(disk.timer?.step).toEqual({ preset: "p", index: 0 }),
  );
});

it("plays a sound from settings and at the end of a step", async () => {
  const start = vi.fn();
  const node = {
    connect: (next: unknown) => next,
    start,
    stop: vi.fn(),
    frequency: { value: 0 },
    gain: {
      setValueAtTime: vi.fn(),
      linearRampToValueAtTime: vi.fn(),
      exponentialRampToValueAtTime: vi.fn(),
    },
  };
  vi.stubGlobal(
    "AudioContext",
    class {
      currentTime = 0;
      destination = {};
      createOscillator = () => node;
      createGain = () => node;
      close = async () => undefined;
    },
  );
  const user = userEvent.setup();
  await mount({});
  await user.click(screen.getByRole("button", { name: "Settings" }));
  const listen = screen.getByRole("button", {
    name: "Listen to sound after a step",
  });
  expect(listen).toBeDisabled();
  await user.selectOptions(screen.getByLabelText("Sound after a step"), "Wood");
  await user.click(listen);
  expect(start).toHaveBeenCalledTimes(2);
  expect(disk.endSounds).toEqual({ step: "Wood", plan: "Off" });
  vi.unstubAllGlobals();
});

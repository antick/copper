import { expect, it } from "vitest";
import {
  begin,
  beginNext,
  complete,
  elapsed,
  endMessage,
  type FocusData,
  finish,
  free,
  initial,
  parseFocus,
  progress,
  toggle,
} from "../../../shared/focus";

it("restores a paused stopwatch without counting the gap", () => {
  const started = begin(initial, free, "Stopwatch", 1000);
  const paused = parseFocus(JSON.stringify(toggle(started, 6000)));
  expect(paused.timer && elapsed(paused.timer, 16000)).toBe(5);
  expect(finish(toggle(paused, 16000), 20000).sessions[0].seconds).toBe(9);
});
it("caps overdue intervals and excludes long breaks", () => {
  const d = finish(
    begin({ ...initial, round: 3 }, free, "Pomodoro", 1000),
    5000000,
  );
  expect(d.sessions[0].seconds).toBe(1500);
  const rest = begin(d, free, "Pomodoro", 5000000, true);
  expect(rest.timer?.limit).toBe(900);
  expect(finish(rest, 9000000).sessions).toEqual(d.sessions);
});

it("upgrades legacy rows independently and keeps their IDs across reloads", () => {
  const row = { ...free, at: 1000, seconds: 60 };
  const data = parseFocus(
    JSON.stringify({ ...initial, sessions: [row, row], plans: [row] }),
  );
  const ids = [...data.sessions, ...data.plans].map((e) => e.id);
  expect(new Set(ids).size).toBe(3);
  expect(parseFocus(JSON.stringify(data))).toEqual(data);
  expect(() =>
    parseFocus(JSON.stringify({ ...data, plans: [data.sessions[0]] })),
  ).toThrow(/Duplicate/);
});

it.each([0, 1.5, 86401])(
  "rejects a planned block of %s seconds on load",
  (seconds) => {
    const raw = JSON.stringify({
      ...initial,
      plans: [{ ...free, at: 1000, seconds }],
    });
    expect(() => parseFocus(raw)).toThrow("Invalid Focus data");
  },
);

const PLAN: FocusData = {
  ...initial,
  preset: "p",
  presets: [
    {
      id: "p",
      name: "Deep work",
      steps: [
        { kind: "focus", minutes: 50 },
        { kind: "break", minutes: 10 },
        { kind: "focus", minutes: 50 },
        { kind: "break", minutes: 20 },
      ],
    },
  ],
};
const minutes = (count: number) => count * 60_000;

it("runs the steps of a plan in order and counts only focus", () => {
  let d = begin(PLAN, free, "Pomodoro", 1000);
  let now = 1000;
  const lengths: number[] = [];
  for (;;) {
    const ended = d.timer;
    if (!ended) break;
    lengths.push(ended.limit / 60);
    now += ended.limit * 1000;
    d = beginNext(complete(d, now), ended, now);
  }
  expect(lengths).toEqual([50, 10, 50, 20]);
  expect(d.sessions.map(({ seconds }) => seconds)).toEqual([3000, 3000]);
  // Pomodoros are counted on their own.
  expect(d.round).toBe(0);
});

it("keeps the length of the running step when its plan changes", () => {
  const d = begin(PLAN, free, "Pomodoro", 1000);
  const edited: FocusData = {
    ...d,
    presets: [
      {
        id: "p",
        name: "Deep work",
        steps: [
          { kind: "focus", minutes: 5 },
          { kind: "break", minutes: 7 },
        ],
      },
    ],
  };
  expect(edited.timer?.limit).toBe(3000);
  const ended = edited.timer;
  if (!ended) throw Error("No timer");
  const done = complete(edited, 1000 + minutes(50));
  expect(done.timer).toBeNull();
  expect(beginNext(done, ended, minutes(51)).timer).toMatchObject({
    break: true,
    limit: 420,
  });
  // A deleted plan ends with its step.
  expect(beginNext({ ...done, presets: [] }, ended, minutes(51)).timer).toBe(
    null,
  );
});

it.each([
  ["breaks", true, false],
  ["focus", false, true],
])("starts only %s automatically", (_name, breaks, focus) => {
  const d = begin(
    { ...PLAN, automatic: { breaks, focus } },
    free,
    "Pomodoro",
    1000,
  );
  const afterFocus = complete(d, 1000 + minutes(50));
  expect(Boolean(afterFocus.timer)).toBe(breaks);
  const ended = d.timer;
  if (!ended) throw Error("No timer");
  const rest = beginNext({ ...afterFocus, timer: null }, ended, minutes(51));
  expect(Boolean(complete(rest, minutes(61)).timer)).toBe(focus);
});

it("completes one step at most after the computer slept", () => {
  const d = begin(
    { ...PLAN, automatic: { breaks: true, focus: true } },
    free,
    "Pomodoro",
    1000,
  );
  const done = complete(d, 1000 + minutes(8 * 60));
  expect(done.timer).toBeNull();
  expect(done.sessions.map(({ seconds }) => seconds)).toEqual([3000]);
});

it("starts Pomodoro breaks automatically, with a long one after four", () => {
  const d = begin(
    { ...initial, round: 3, automatic: { breaks: true, focus: false } },
    free,
    "Pomodoro",
    1000,
  );
  expect(complete(d, 1000 + minutes(25)).timer).toMatchObject({
    break: true,
    limit: 900,
  });
});

it("names the next step when one ends", () => {
  const d = begin(PLAN, free, "Pomodoro", 1000);
  const ended = d.timer;
  if (!ended) throw Error("No timer");
  const at = (index: number, rest: boolean) => ({
    ...ended,
    break: rest,
    step: { preset: "p", index },
  });
  const idle = { ...d, timer: null };
  expect(endMessage(idle, ended)).toBe(
    "Focus done. Next: a break of 10 minutes.",
  );
  expect(endMessage(idle, at(1, true))).toBe(
    "Break over. Next: 50 minutes of focus.",
  );
  expect(endMessage(idle, at(3, true))).toBe(
    "Break over. “Deep work” is complete.",
  );
  expect(endMessage(d, ended)).toContain("Now: a break");
  expect(endMessage(idle, { ...ended, mode: "Countdown" })).toBe(
    "Focus session complete",
  );
});

it("knows the place in a plan and in a row of Pomodoros", () => {
  expect(progress(PLAN)?.index).toBe(0);
  const pomodoro = begin({ ...initial, round: 1 }, free, "Pomodoro", 1000);
  expect(progress(pomodoro)).toMatchObject({ index: 2, name: "Pomodoro" });
  const ended = pomodoro.timer;
  if (!ended) throw Error("No timer");
  const done = complete(pomodoro, 1000 + minutes(25));
  expect(progress(done, ended)?.index).toBe(3);
  const rest = beginNext(done, ended, minutes(30));
  expect(progress(rest)?.index).toBe(3);
  expect(progress({ ...rest, timer: null }, rest.timer)?.index).toBe(4);
});

it("refuses plans that can't run", () => {
  expect(parseFocus(JSON.stringify(PLAN))).toEqual(PLAN);
  for (const bad of [
    { presets: [{ id: "p", name: "x", steps: [] }] },
    { presets: [{ id: "p", name: "x", steps: [{ kind: "nap", minutes: 5 }] }] },
    { automatic: { breaks: "yes", focus: false } },
    { endSounds: { step: "Loud", plan: "Off" } },
  ])
    expect(() => parseFocus(JSON.stringify({ ...initial, ...bad }))).toThrow(
      "Invalid Focus data",
    );
});

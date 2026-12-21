import { expect, it } from "vitest";
import {
  begin,
  elapsed,
  finish,
  free,
  initial,
  parseFocus,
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

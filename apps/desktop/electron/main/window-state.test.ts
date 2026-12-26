import { expect, it, vi } from "vitest";

vi.mock("electron", () => ({}));

import { defaultSettings } from "../native/settings";
import { readSettingsFile, settingsFile } from "../native/settings-transfer";
import { fitWindow } from "./window-state";

const laptop = { x: 0, y: 0, width: 1440, height: 900 };
const second = { x: 1440, y: 0, width: 2560, height: 1440 };

it("opens where it was, unless that screen is gone", () => {
  const place = { x: 1700, y: 100, width: 1500, height: 1000 };
  expect(fitWindow(place, [laptop, second])).toEqual({
    ...place,
    maximized: false,
  });
  const alone = fitWindow(place, [laptop]);
  expect(alone.x).toBeUndefined();
  expect(alone).toMatchObject({ width: 1440, height: 900 });
});

it("ignores a damaged place and keeps a useful size", () => {
  const usual = fitWindow(null, [laptop]);
  expect(fitWindow({ x: "1", width: NaN, height: -4 }, [laptop])).toMatchObject(
    { width: usual.width, maximized: false },
  );
  expect(fitWindow({ width: 10, height: 10 }, [laptop]).width).toBeGreaterThan(
    300,
  );
});

it("moves settings without the parts of one computer", () => {
  const text = settingsFile({
    ...defaultSettings,
    tabSize: 4,
    ownThemes: "[]",
    startWithComputer: true,
    floatingNote: '{"vault":"/home/me"}',
  });
  expect(text).not.toContain("/home/me");
  const read = readSettingsFile(text, {
    ...defaultSettings,
    floatingNote: "here",
  });
  expect(read).toMatchObject({
    tabSize: 4,
    startWithComputer: false,
    floatingNote: "here",
  });
  // Nobody else's file can let other apps in, or shut them out.
  expect(
    settingsFile({ ...defaultSettings, mcpAccess: "write" }),
  ).not.toContain("mcpAccess");
  for (const mcpAccess of ["off", "read"])
    expect(
      readSettingsFile(
        '{"kind":"copper-settings","settings":{"mcpAccess":"write"}}',
        { ...defaultSettings, mcpAccess },
      ).mcpAccess,
    ).toBe(mcpAccess);
  expect(
    readSettingsFile(
      '{"kind":"copper-settings","settings":{"tabSize":"x","evil":1}}',
      defaultSettings,
    ),
  ).not.toHaveProperty("evil");
  for (const bad of ["", "[]", '{"theme":"dark"}'])
    expect(() => readSettingsFile(bad, defaultSettings)).toThrow(/no Copper/);
});

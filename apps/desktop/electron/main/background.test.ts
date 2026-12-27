import { beforeEach, expect, it, vi } from "vitest";
import { BACKGROUND_FLAG } from "../../shared/note-window";
import { startsInBackground } from "./background";

const mocks = vi.hoisted(() => ({ atLogin: false, setting: true }));
vi.mock("electron", () => ({
  app: { getLoginItemSettings: () => ({ wasOpenedAtLogin: mocks.atLogin }) },
}));
vi.mock("../native/settings", () => ({
  loadSettings: () => ({ startWithComputer: mocks.setting }),
}));
vi.mock("./note-window", () => ({ toggleFloatingNote: vi.fn() }));
vi.mock("./quiet-windows", () => ({ keepHidden: vi.fn() }));
vi.mock("./recent-notes", () => ({ recentItems: () => [] }));

beforeEach(() => {
  mocks.atLogin = false;
  mocks.setting = true;
});

it("knows on every system that the computer started Copper", () => {
  expect(startsInBackground(["copper", BACKGROUND_FLAG], "linux")).toBe(true);
  expect(startsInBackground(["copper", BACKGROUND_FLAG], "win32")).toBe(true);
  expect(startsInBackground(["copper"], "darwin")).toBe(false);
  // A Mac gives no arguments.
  mocks.atLogin = true;
  expect(startsInBackground(["copper"], "darwin")).toBe(true);
  expect(startsInBackground(["copper"], "linux")).toBe(false);
  // The user can add Copper to the login items of the system without this.
  mocks.setting = false;
  expect(startsInBackground(["copper"], "darwin")).toBe(false);
});

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ rates: vi.fn(async () => null) }));
vi.mock("electron", () => ({ app: {}, dialog: {}, shell: {} }));
vi.mock("./security", () => ({ mainWindow: () => null }));
vi.mock("./spelling", () => ({}));
vi.mock("./watch", () => ({}));
vi.mock("../native/currency-rates", () => ({ currencyRates: mocks.rates }));

import { loadSettings, saveSettings } from "../native/settings";
import { handleCommand } from "./handlers";
import { appState } from "./state";

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "copper-setting-"));
  appState.configDir = dir;
  appState.dataDir = dir;
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

it("downloads rates only while the setting is on", async () => {
  expect(await handleCommand("currency_rates", {})).toBeNull();
  // The page can't ask for it either.
  await handleCommand("currency_rates", { currencyRates: true });
  expect(mocks.rates).not.toHaveBeenCalled();
  saveSettings(dir, { ...loadSettings(dir), currencyRates: true });
  await handleCommand("currency_rates", {});
  expect(mocks.rates).toHaveBeenCalledWith(dir);
});

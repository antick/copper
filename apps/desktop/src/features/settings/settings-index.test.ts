import { expect, it } from "vitest";
import {
  findSettings,
  SETTINGS_INDEX,
} from "@/features/settings/settings-index";

const pages = import.meta.glob("../../routes/settings/*.tsx", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;
const parts = import.meta.glob("./*.tsx", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

it("knows every settings row by name", () => {
  const known = new Set(SETTINGS_INDEX.map(({ label }) => label));
  const missing = Object.entries({ ...pages, ...parts })
    .filter(([file]) => !/test|assistant/.test(file))
    .flatMap(([, source]) =>
      [...source.matchAll(/<SettingsRow\s+label="([^"]+)"/g)].map(
        ([, label]) => label,
      ),
    )
    .filter((label) => !known.has(label));
  expect(missing).toEqual([]);
});

it("finds settings by other words", () => {
  const names = (text: string) => findSettings(text).map(({ label }) => label);
  expect(names("synonyms")).toEqual(["Words that mean the same"]);
  expect(names("font")).toEqual(["Font face", "Font size"]);
  expect(names("ollama")).toEqual(["Assistant"]);
  expect(names("  ")).toEqual([]);
});

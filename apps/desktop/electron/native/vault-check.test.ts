import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { cardFacts, parseFactCard } from "../../shared/fact-card";
import { saveRecording } from "./recordings";
import { checkVault, foundSettings, hasOtherSettings } from "./vault-check";

let root = "";
const put = (name: string, contents: string | Buffer) => {
  const file = path.join(root, name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, contents);
};
beforeEach(() => {
  root = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "copper-check-")),
  );
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

it("names what doesn't work without changing a file", () => {
  put("Plan.md", "[[Trip]] [[Nowhere]] `[[Code]]` ![[map.png]]\n");
  put("Trip.md", "```dataview\nLIST\n```\n%%hidden%%\n<% tp.date %>\n");
  put("Old.md", Buffer.from("caf\xe9 au lait", "latin1"));
  put("pics/map.png", "x");
  put(".hidden/no.md", "[[Gone]]");
  const before = fs.readFileSync(path.join(root, "Old.md"));
  const { notes, others, findings } = checkVault(root);
  expect([notes, others]).toEqual([3, 1]);
  const at = (word: string) =>
    findings.find(({ label }) => label.includes(word))?.paths;
  expect(at("UTF-8")).toEqual(["Old.md"]);
  expect(at("exist yet")).toEqual(["Plan.md"]);
  expect(at("add-ons")).toEqual(["Trip.md"]);
  expect(at("%% signs")).toEqual(["Trip.md"]);
  expect(at("Template commands")).toEqual(["Trip.md"]);
  expect(fs.readFileSync(path.join(root, "Old.md"))).toEqual(before);
});

it("reads the settings of another app and leaves out what it can't use", () => {
  put("Plan.md", "");
  const config = (name: string, value: unknown) =>
    put(`.obsidian/${name}`, JSON.stringify(value));
  expect(hasOtherSettings(root)).toBe(false);
  config("app.json", {
    attachmentFolderPath: "Files/Pictures",
    vimMode: true,
    readableLineLength: false,
  });
  config("daily-notes.json", { folder: "Days", format: "YYYY/MM/DD" });
  config("templates.json", { folder: "../outside" });
  config("appearance.json", { baseFontSize: 400, accentColor: "red" });
  config("bookmarks.json", {
    items: [
      { type: "group", items: [{ type: "file", path: "Plan.md" }] },
      { type: "file", path: "../secret.md" },
      { type: "file", path: "Gone.md" },
    ],
  });
  const { settings, favorites } = foundSettings(root);
  expect(settings.map(({ name, value }) => [name, value])).toEqual([
    ["attachmentFolder", "Files/Pictures"],
    ["dailyFolder", "Days"],
    ["dailyName", "YYYY/MM/DD"],
    ["vimKeys", true],
    ["textWidth", 0],
  ]);
  expect(favorites).toEqual(["Plan.md"]);
  config("daily-notes.json", { format: "gggg-[W]ww" });
  expect(foundSettings(root).settings.map(({ name }) => name)).not.toContain(
    "dailyName",
  );
  put(".obsidian/app.json", "{");
  expect(() => checkVault(root)).not.toThrow();
});

it("saves recordings only when they are sound", () => {
  const webm = Buffer.concat([
    Buffer.from([0x1a, 0x45, 0xdf, 0xa3]),
    Buffer.alloc(20),
  ]).toString("base64");
  expect(saveRecording(root, "attachments", "Recording 1", webm)).toBe(
    "attachments/Recording 1.webm",
  );
  const text = Buffer.from("#!/bin/sh evil").toString("base64");
  expect(() => saveRecording(root, "a", "x", text)).toThrow(/not a recording/);
  expect(() => saveRecording(root, "a", "../x", webm)).toThrow(/name/);
  expect(() => saveRecording(root, "../a", "x", webm)).toThrow();
});

it("chooses the facts of a card", () => {
  const properties = {
    Born: 1815,
    tags: ["x"],
    cover: "[[ada.png|200]]",
    known: ["Notes", "Engine"],
    alive: false,
    extra: { a: 1 },
  };
  expect(cardFacts(parseFactCard(""), properties)).toEqual({
    picture: "ada.png",
    rows: [
      { name: "Born", value: "1815" },
      { name: "known", value: "Notes, Engine" },
      { name: "alive", value: "No" },
    ],
  });
  const card = parseFactCard("note: [[Ada]]\nshow: known, born, none\n");
  expect(card.note).toBe("Ada");
  expect(cardFacts(card, properties).rows.map(({ name }) => name)).toEqual([
    "known",
    "Born",
  ]);
});

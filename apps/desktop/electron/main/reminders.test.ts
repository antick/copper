import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, it, vi } from "vitest";
import { addEvent } from "../../shared/calendar";
import * as calendar from "../native/calendar";
import { indexVault } from "../native/index/indexer";
import { defaultSettings } from "../native/settings";
import { remindersBetween } from "./reminders";

vi.mock("electron", () => ({ Notification: class {} }));
vi.mock("./state", () => ({ appState: {} }));

it("counts only the to-dos that the to-do list shows", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "copper-remind-"));
  try {
    const root = path.join(home, "Vault");
    const db = path.join(home, "index.db");
    const settings = {
      ...defaultSettings,
      remindWorkAt: "09:00",
      hiddenFolders: ["Secret"],
      templatesFolder: "Templates",
    };
    const put = (name: string, text: string) => {
      const file = path.join(root, name);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, text);
    };
    put("Secret/a.md", "- [ ] Hidden [due:: 2026-12-28]");
    put("Templates/a.md", "- [ ] Template [due:: 2026-12-28]");
    indexVault(db, root);
    const at = (time: string) => new Date(`2026-12-28T${time}`).getTime();
    const due = () =>
      remindersBetween(root, db, settings, at("08:59"), at("09:00:30"));
    expect(due()).toEqual([]);
    put("Plan.md", "- [ ] Call Sam [due:: 2026-12-28]");
    indexVault(db, root);
    expect(due()).toHaveLength(1);
    expect(JSON.stringify(due())).toContain("Call Sam");
    expect(JSON.stringify(due())).not.toMatch(/Hidden|Template/);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

it("works a calendar out once, and again when it changes", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "copper-remind-"));
  const read = vi.spyOn(calendar, "calendarEvents");
  try {
    const root = path.join(home, "Vault");
    const file = path.join(root, "Calendar/Events.ics");
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const event = (title: string, start: string) => ({
      title,
      start,
      end: start,
      repeat: null,
      place: "",
      notes: "",
      remind: 0,
    });
    fs.writeFileSync(file, addEvent("", "a", event("Tea", "2026-12-28T10:00")));
    const settings = { ...defaultSettings, remindEvents: true };
    const at = (time: string) => new Date(time).getTime();
    const check = (from: string, to: string) =>
      remindersBetween(root, "", settings, at(from), at(to)).map(
        ({ title }) => title,
      );
    expect(check("2026-12-28T09:58", "2026-12-28T09:59")).toEqual([]);
    expect(check("2026-12-28T09:59", "2026-12-28T10:00")).toEqual(["Tea"]);
    expect(check("2026-12-28T10:00", "2026-12-28T10:01")).toEqual([]);
    expect(read).toHaveBeenCalledOnce();
    fs.writeFileSync(
      file,
      addEvent(
        fs.readFileSync(file, "utf8"),
        "b",
        event("Walk", "2026-12-28T10:02"),
      ),
    );
    expect(check("2026-12-28T10:01", "2026-12-28T10:02")).toEqual(["Walk"]);
    expect(read).toHaveBeenCalledTimes(2);
    check("2026-12-29T10:01", "2026-12-29T10:02");
    expect(read).toHaveBeenCalledTimes(3);
  } finally {
    read.mockRestore();
    fs.rmSync(home, { recursive: true, force: true });
  }
});

it("reminds of an event before midnight when the computer wakes after it", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "copper-remind-"));
  try {
    const file = path.join(home, "Calendar/Events.ics");
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const late = {
      title: "Late train",
      start: "2026-12-28T23:45",
      end: "2026-12-28T23:55",
      repeat: null,
      place: "",
      notes: "",
      remind: 0,
    };
    fs.writeFileSync(file, addEvent("", "a", late));
    const settings = { ...defaultSettings, remindEvents: true };
    const at = (time: string) => new Date(time).getTime();
    const check = (from: string, to: string) =>
      remindersBetween(home, "", settings, at(from), at(to)).map(
        ({ title }) => title,
      );
    expect(check("2026-12-28T23:40", "2026-12-29T00:10")).toEqual([
      "Late train",
    ]);
    expect(check("2026-12-29T00:10", "2026-12-29T00:11")).toEqual([]);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

it("finds the events of the usual folder when the setting is empty", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "copper-remind-"));
  try {
    const file = path.join(home, "Calendar/Events.ics");
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tea = {
      title: "Tea",
      start: "2026-12-28T10:00",
      end: "2026-12-28T10:30",
      repeat: null,
      place: "",
      notes: "",
      remind: 0,
    };
    fs.writeFileSync(file, addEvent("", "a", tea));
    expect(
      remindersBetween(
        home,
        "",
        { ...defaultSettings, remindEvents: true, calendarFolder: "" },
        new Date("2026-12-28T09:59").getTime(),
        new Date("2026-12-28T10:00").getTime(),
      ).map(({ title }) => title),
    ).toEqual(["Tea"]);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

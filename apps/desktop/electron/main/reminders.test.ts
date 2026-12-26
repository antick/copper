import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, it, vi } from "vitest";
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

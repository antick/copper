import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { initial } from "../../shared/focus";
import { readFocus, writeFocus } from "./focus";

it("round trips Focus without overwriting newer Vault data", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "focus-"));
  try {
    const rev = readFocus(root).revision;
    const raw = JSON.stringify(initial);
    writeFocus(root, raw, rev);
    expect(readFocus(root).data).toEqual(initial);
    expect(() => writeFocus(root, raw, rev)).toThrow(
      expect.objectContaining({ code: "focus_conflict" }),
    );
    expect(() => writeFocus(root, "{}", readFocus(root).revision)).toThrow();
    expect(readFocus(root).data).toEqual(initial);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
it.skipIf(process.platform === "win32")(
  "refuses a linked storage file even within the Vault",
  () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "focus-link-"));
    try {
      fs.mkdirSync(path.join(root, ".copper"));
      const note = path.join(root, "note.md");
      fs.writeFileSync(note, "private");
      fs.symlinkSync(note, path.join(root, ".copper/focus.json"));
      expect(() => readFocus(root)).toThrow();
      expect(() => writeFocus(root, JSON.stringify(initial), "")).toThrow();
      expect(fs.readFileSync(note, "utf8")).toBe("private");
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  },
);

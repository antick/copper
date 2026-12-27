import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { BrowserWindow } from "electron";
import { expect, it, vi } from "vitest";
import {
  alsoWatchFor,
  setWatchWindow,
  stopVaultWatcher,
  syncWatching,
  watchVault,
} from "./watch";

it("delivers hidden task edits while ignoring other hidden content", async () => {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), "copper-task-watch-"));
  const root = path.join(parent, ".vault");
  const source = ".copper/tasks/issues/ISSUE-1.md";
  fs.mkdirSync(path.join(root, ".copper/tasks/issues"), { recursive: true });
  fs.writeFileSync(path.join(root, source), "# One");
  const send = vi.fn();
  setWatchWindow({ webContents: { send } } as unknown as BrowserWindow);
  try {
    watchVault(fs.realpathSync(root));
    // The system can take a moment to report changes. Confirm delivery before
    // measuring one-shot source edits.
    let probe = 0;
    await vi.waitFor(
      () => {
        fs.writeFileSync(path.join(root, `watch-ready-${probe++}.md`), "ready");
        expect(
          send.mock.calls.some(
            ([, event]) =>
              event.type === "created" && event.path.startsWith("watch-ready-"),
          ),
        ).toBe(true);
      },
      { timeout: 3000 },
    );
    fs.writeFileSync(path.join(root, "Note.md"), "visible");
    await vi.waitFor(
      () =>
        expect(send).toHaveBeenCalledWith("vault://fs", {
          type: "created",
          path: "Note.md",
        }),
      { timeout: 3000 },
    );
    await fs.promises.writeFile(path.join(root, source), "# Edited");
    await fs.promises.writeFile(
      path.join(root, ".copper/private.md"),
      "hidden",
    );
    await vi.waitFor(
      () =>
        expect(send).toHaveBeenCalledWith("vault://fs", {
          type: "modified",
          path: source,
        }),
      { timeout: 3000 },
    );
    expect(
      send.mock.calls.every(([, event]) => event.path !== ".copper/private.md"),
    ).toBe(true);
  } finally {
    stopVaultWatcher();
    setWatchWindow(null);
    fs.rmSync(parent, { recursive: true, force: true });
  }
});

it("tells each window only of its own Vault, also when that is not shown", async () => {
  const parent = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "copper-two-vaults-")),
  );
  const [first, second] = ["first", "second"].map((name) => {
    const root = path.join(parent, name);
    fs.mkdirSync(root);
    return root;
  });
  const main = vi.fn();
  const send = vi.fn();
  let roots = [first];
  setWatchWindow({ webContents: { send: main } } as unknown as BrowserWindow);
  alsoWatchFor({ send, roots: () => roots });
  /** Writes until the change is heard. */
  const heard = async (root: string) => {
    let count = 0;
    await vi.waitFor(
      () => {
        fs.writeFileSync(path.join(root, `n${count++}.md`), "x");
        expect(send.mock.calls.some(([, , from]) => from === root)).toBe(true);
      },
      { timeout: 3000 },
    );
  };
  try {
    watchVault(first);
    await heard(first);
    expect(main).toHaveBeenCalled();
    // The main window goes to another Vault, and the note window stays.
    watchVault(second);
    await heard(second);
    await new Promise((resolve) => setTimeout(resolve, 150));
    main.mockClear();
    send.mockClear();
    await heard(first);
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(main).not.toHaveBeenCalled();
    expect(send.mock.calls.every(([, , root]) => root === first)).toBe(true);
    // Its last window closes.
    roots = [];
    syncWatching();
    send.mockClear();
    fs.writeFileSync(path.join(first, "late.md"), "x");
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(send).not.toHaveBeenCalled();
  } finally {
    stopVaultWatcher();
    setWatchWindow(null);
    alsoWatchFor({ send: () => undefined, roots: () => [] });
    fs.rmSync(parent, { recursive: true, force: true });
  }
});

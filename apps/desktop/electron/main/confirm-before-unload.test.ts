import { EventEmitter } from "node:events";
import { type BrowserWindow, dialog } from "electron";
import { expect, it, vi } from "vitest";
import { confirmBeforeUnload } from "./confirm-before-unload";

vi.mock("electron", () => ({ dialog: { showMessageBoxSync: vi.fn() } }));
it.each([0, 1])(
  "allows unloading only for explicit discard (choice %i)",
  (choice) => {
    const webContents = new EventEmitter();
    const window = { webContents } as unknown as BrowserWindow;
    vi.mocked(dialog.showMessageBoxSync).mockReturnValue(choice);
    confirmBeforeUnload(window);
    const preventDefault = vi.fn();
    webContents.emit("will-prevent-unload", { preventDefault });
    expect(dialog.showMessageBoxSync).toHaveBeenCalledWith(
      window,
      expect.objectContaining({
        buttons: ["Keep editing", "Discard"],
        defaultId: 0,
        cancelId: 0,
      }),
    );
    expect(preventDefault).toHaveBeenCalledTimes(choice);
  },
);

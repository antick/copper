import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  appHandlers: new Map<string, (...args: unknown[]) => void>(),
  windows: [] as Array<{
    webContents: {
      mainFrame: { url: string };
      send: ReturnType<typeof vi.fn>;
      on: ReturnType<typeof vi.fn>;
    };
  }>,
  exportNote: vi.fn(),
}));

vi.mock("electron", () => {
  class FakeWindow {
    webContents = {
      mainFrame: { url: "" },
      send: vi.fn(),
      on: vi.fn(),
    };
    constructor() {
      mocks.windows.push(this);
    }
    on() {}
    async loadURL(url: string) {
      this.webContents.mainFrame.url = url;
    }
    isMinimized() {
      return false;
    }
    restore() {}
    show() {}
    focus() {}
  }
  return {
    app: {
      on: (name: string, handler: (...args: unknown[]) => void) =>
        mocks.appHandlers.set(name, handler),
    },
    BrowserWindow: FakeWindow,
    dialog: {},
    shell: {},
  };
});
vi.mock("./note-export", () => ({ exportNote: mocks.exportNote }));
vi.mock("./security", () => ({ secureWindow: vi.fn() }));
vi.mock("./confirm-before-unload", () => ({ confirmBeforeUnload: vi.fn() }));
vi.mock("./preload-path", () => ({
  resolvePreloadScript: () => "/preload.js",
}));
vi.mock("./runtime", () => ({ isPackagedApp: () => true }));
vi.mock("./state", () => ({ appState: {} }));

import { installViewer } from "./viewer";

let folder: string;
let viewer: ReturnType<typeof installViewer>;
let workspace = vi.fn();
let capture = vi.fn();

beforeEach(() => {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), "copper-viewer-test-"));
  mocks.appHandlers.clear();
  mocks.windows.length = 0;
  mocks.exportNote.mockReset().mockResolvedValue("saved");
  workspace = vi.fn();
  capture = vi.fn();
  viewer = installViewer(workspace, capture);
});

afterEach(async () => {
  const window = mocks.windows[0];
  if (window) {
    for (const [, event] of window.webContents.send.mock.calls) {
      const id = (event as { file?: { id: string } }).file?.id;
      if (id) await viewer.invoke(senderOf(window), { action: "close", id });
    }
  }
  fs.rmSync(folder, { recursive: true, force: true });
});

function senderOf(window: (typeof mocks.windows)[number]) {
  return {
    sender: window.webContents,
    senderFrame: window.webContents.mainFrame,
  } as never;
}

/** Open a Markdown file in the viewer window and return its document id. */
async function openFile(name: string) {
  const file = path.join(folder, name);
  fs.writeFileSync(file, "# Trip\n");
  viewer.start();
  mocks.appHandlers.get("second-instance")?.({}, ["copper", file], folder);
  const window = mocks.windows[0];
  await viewer.invoke(senderOf(window), { action: "ready" });
  const opened = window.webContents.send.mock.calls
    .map(([, event]) => event as { file?: { id: string } })
    .find((event) => event.file);
  if (!opened?.file) throw new Error("The viewer did not open the file");
  return { window, id: opened.file.id };
}

it("exports the open file with its name from disk and the chosen format", async () => {
  const { window, id } = await openFile("Trip plan.md");
  await expect(
    viewer.invoke(senderOf(window), {
      action: "export",
      id,
      value: "<p>Trip</p>",
      hash: "pdf",
    }),
  ).resolves.toBe("saved");
  expect(mocks.exportNote).toHaveBeenCalledWith(window.webContents, {
    format: "pdf",
    name: "Trip plan",
    html: "<p>Trip</p>",
  });
});

it("refuses an unknown format, an unknown file and another sender", async () => {
  const { window, id } = await openFile("note.markdown");
  await expect(
    viewer.invoke(senderOf(window), {
      action: "export",
      id,
      value: "<p></p>",
      hash: "docx",
    }),
  ).rejects.toThrow("Choose PDF or HTML");
  await expect(
    viewer.invoke(senderOf(window), {
      action: "export",
      id: "not-open",
      value: "<p></p>",
      hash: "html",
    }),
  ).rejects.toThrow("File is no longer open");
  const stranger = {
    mainFrame: { url: window.webContents.mainFrame.url },
  };
  await expect(
    viewer.invoke(
      { sender: stranger, senderFrame: stranger.mainFrame } as never,
      { action: "export", id, value: "<p></p>", hash: "html" },
    ),
  ).rejects.toThrow("Invalid viewer");
  expect(mocks.exportNote).not.toHaveBeenCalled();
});

it("captures from the command line without opening the workspace", () => {
  viewer.start();
  expect(workspace).toHaveBeenCalledTimes(1);
  const again = mocks.appHandlers.get("second-instance");
  again?.({}, ["copper", "--capture"], folder);
  expect(capture).toHaveBeenCalledTimes(1);
  expect(workspace).toHaveBeenCalledTimes(1);
  again?.({}, ["copper"], folder);
  expect(workspace).toHaveBeenCalledTimes(2);

  const { argv } = process;
  process.argv = [...argv, "--capture"];
  try {
    installViewer(workspace, capture).start();
  } finally {
    process.argv = argv;
  }
  expect(capture).toHaveBeenCalledTimes(2);
  expect(workspace).toHaveBeenCalledTimes(2);
});

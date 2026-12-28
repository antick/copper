import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  it,
  vi,
} from "vitest";
import { setLock } from "../locks";
import { saveWebClip } from "./web-clip";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);
let base = "";
const server = http.createServer((request, response) => {
  if (request.url === "/a.png")
    return response.writeHead(200, { "content-type": "image/png" }).end(PNG);
  if (request.url === "/fake.png")
    return response
      .writeHead(200, { "content-type": "image/png" })
      .end("<script>");
  if (request.url === "/slow.png") return undefined;
  return response.writeHead(404).end();
});
beforeAll(async () => {
  await new Promise<void>((resolve) =>
    server.listen(0, "127.0.0.1", () => resolve()),
  );
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => {
  server.closeAllConnections();
  server.close();
});

let root = "";
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "copper-clip-"));
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

const files = () =>
  fs
    .readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) =>
      path.relative(root, path.join(entry.parentPath, entry.name)),
    )
    .sort();
const clip = (title: string, pictures: string[]) => ({
  title,
  folder: "Library/Inbox",
  attachmentFolder: "attachments",
  contents: pictures.map((url) => `![](${url})`).join("\n"),
  pictures: pictures.map((url) => ({ url, target: url })),
});
const local = { allowPrivate: true };

it("saves the note and its pictures, and keeps links to the ones it can't", async () => {
  const pictures = ["/a.png", "/fake.png", "/gone.png"].map(
    (name) => base + name,
  );
  const first = await saveWebClip(root, clip("A: [B] #1/2", pictures), local);
  expect(first).toEqual({ path: "Library/Inbox/A   B   1 2.md", missed: 2 });
  expect(fs.readFileSync(path.join(root, first.path), "utf8")).toBe(
    `![](../../attachments/A%20%20%20B%20%20%201%202.png)\n![](${base}/fake.png)\n![](${base}/gone.png)`,
  );
  const second = await saveWebClip(root, clip("A: [B] #1/2", []), local);
  expect(second.path).toBe("Library/Inbox/A   B   1 2-2.md");
});

it("leaves nothing behind when it is canceled", async () => {
  const controller = new AbortController();
  const saving = saveWebClip(
    root,
    clip("Page", [`${base}/a.png`, `${base}/slow.png`]),
    { ...local, signal: controller.signal },
  );
  setTimeout(() => controller.abort(), 50);
  await expect(saving).rejects.toThrow("Canceled");
  expect(files()).toEqual([]);
});

it("clips a page again beside a locked note, and keeps its picture", async () => {
  const page = clip("Page", [`${base}/a.png`]);
  await saveWebClip(root, page, local);
  setLock(root, "Library/Inbox/Page.md", true);
  expect((await saveWebClip(root, page, local)).path).toBe(
    "Library/Inbox/Page-2.md",
  );
  // A clip that fails takes out only its own pictures.
  fs.writeFileSync(path.join(root, "Library/Inbox/note.md"), "mine");
  setLock(root, "Library/Inbox/note.md", true);
  const write = vi.spyOn(fs, "writeFileSync").mockImplementationOnce(() => {
    throw new Error("Disk full");
  });
  await expect(saveWebClip(root, page, local)).rejects.toThrow("Disk full");
  write.mockRestore();
  expect(files()).toContain("attachments/Page.png");
});

it("doesn't download pictures from private addresses", async () => {
  const saved = await saveWebClip(root, clip("Page", [`${base}/a.png`]));
  expect(saved.missed).toBe(1);
  expect(files()).toEqual(["Library/Inbox/Page.md"]);
});

it("refuses folders outside the Vault", async () => {
  await expect(
    saveWebClip(root, { ...clip("Page", []), folder: "../out" }),
  ).rejects.toThrow();
});

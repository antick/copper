import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, expect, it } from "vitest";
import { loadSettings, saveSettings } from "../settings";
import { importAttachment, savePastedImage } from "./attachments";

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0))
    fs.rmSync(root, { recursive: true, force: true });
});

it("never follows a dangling attachment destination outside the vault", () => {
  const root = fs.mkdtempSync(
    path.join(os.tmpdir(), "copper-attachment-security-"),
  );
  roots.push(root);
  const vault = path.join(root, "vault");
  fs.mkdirSync(path.join(vault, "attachments"), { recursive: true });
  const source = path.join(root, "sample.txt");
  const outside = path.join(root, "outside.txt");
  fs.writeFileSync(source, "safe attachment");
  fs.symlinkSync(outside, path.join(vault, "attachments/sample.txt"));
  try {
    importAttachment(vault, "attachments", source);
  } catch {
    /* rejecting the link is safe */
  }
  expect(fs.existsSync(outside)).toBe(false);
  expect(fs.readFileSync(source, "utf8")).toBe("safe attachment");
});

it("keeps existing attachment bytes and rejects an escaping directory", () => {
  const root = fs.mkdtempSync(
    path.join(os.tmpdir(), "copper-attachment-collision-"),
  );
  roots.push(root);
  const vault = path.join(root, "vault");
  fs.mkdirSync(vault);
  const source = path.join(root, "sample.txt");
  fs.writeFileSync(source, "incoming");
  expect(importAttachment(vault, "attachments", source)).toBe(
    "attachments/sample.txt",
  );
  fs.writeFileSync(source, "second");
  expect(importAttachment(vault, "attachments", source)).toBe(
    "attachments/sample-2.txt",
  );
  expect(
    fs.readFileSync(path.join(vault, "attachments/sample.txt"), "utf8"),
  ).toBe("incoming");
  const outside = path.join(root, "outside");
  fs.mkdirSync(outside);
  fs.symlinkSync(outside, path.join(vault, "escape"));
  expect(() => importAttachment(vault, "escape", source)).toThrow();
  expect(fs.readdirSync(outside)).toEqual([]);
});

it("rejects absolute and traversal attachment folders and allows nested names with spaces", () => {
  const root = fs.mkdtempSync(
    path.join(os.tmpdir(), "copper-attachment-folder-validation-"),
  );
  roots.push(root);
  const vault = path.join(root, "vault");
  fs.mkdirSync(vault);
  const source = path.join(root, "sample.txt");
  fs.writeFileSync(source, "attachment");

  expect(() => importAttachment(vault, "/images", source)).toThrow();
  expect(() => importAttachment(vault, "images/../outside", source)).toThrow();
  expect(fs.readdirSync(vault)).toEqual([]);
  expect(importAttachment(vault, "Notes and Images/Raw Uploads", source)).toBe(
    "Notes and Images/Raw Uploads/sample.txt",
  );
  expect(
    fs.readFileSync(
      path.join(vault, "Notes and Images/Raw Uploads/sample.txt"),
      "utf8",
    ),
  ).toBe("attachment");
});

it("imports into a saved attachment folder whose name starts with two dots", () => {
  const root = fs.mkdtempSync(
    path.join(os.tmpdir(), "copper-attachment-prefix-"),
  );
  roots.push(root);
  const vault = path.join(root, "vault");
  const config = path.join(root, "config");
  fs.mkdirSync(vault);
  const source = path.join(root, "sample.txt");
  fs.writeFileSync(source, "safe attachment");

  saveSettings(config, { attachmentFolder: "..attachments" });
  const attachmentFolder = loadSettings(config).attachmentFolder;

  expect(attachmentFolder).toBe("..attachments");
  expect(importAttachment(vault, attachmentFolder, source)).toBe(
    "..attachments/sample.txt",
  );
  expect(
    fs.readFileSync(path.join(vault, "..attachments", "sample.txt"), "utf8"),
  ).toBe("safe attachment");
});

it("rejects Windows-reserved superscript device folders before importing", () => {
  const root = fs.mkdtempSync(
    path.join(os.tmpdir(), "copper-reserved-attachment-folder-"),
  );
  roots.push(root);
  const vault = path.join(root, "vault");
  fs.mkdirSync(vault);
  const source = path.join(root, "sample.txt");
  fs.writeFileSync(source, "attachment to preserve");

  for (const folder of ["COM¹", "LPT³", "images/com².png"]) {
    expect(() => importAttachment(vault, folder, source)).toThrow();
    expect(fs.readdirSync(vault)).toEqual([]);
    expect(fs.readFileSync(source, "utf8")).toBe("attachment to preserve");
  }
});

it("saves a pasted image by its contents under a free, safe name", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "copper-paste-"));
  try {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const save = (name: string, bytes = png) =>
      savePastedImage(root, "files", name, bytes.toString("base64"));
    expect(save("shot.html")).toBe("files/shot.png");
    // Other pictures, so that none of them is already there.
    const other = (sign: string) => Buffer.concat([png, Buffer.from(sign)]);
    expect(save("../../shot.png", other("1"))).toBe("files/shot-2.png");
    expect(save('a:b?".png', other("2"))).toBe("files/a b.png");
    expect(save("...", other("3"))).toBe("files/pasted-image.png");
    expect(save("again.png")).toBe("files/shot.png");
    expect(fs.readdirSync(path.join(root, "files"))).toHaveLength(4);
    expect(fs.readFileSync(path.join(root, "files/shot.png"))).toEqual(png);
    expect(() => save("x.png", Buffer.from("<svg>"))).toThrow(/can paste/);
    expect(() => save("x.png", Buffer.alloc(20 * 1024 * 1024 + 1))).toThrow(
      /larger than 20 MB/,
    );
    expect(() =>
      savePastedImage(root, "../out", "x", png.toString("base64")),
    ).toThrow();
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  appendRecording,
  endRecording,
  readSound,
  startRecording,
} from "./recordings";

let root: string;
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "copper-recording-"));
});
afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(root, { recursive: true, force: true });
});
const base64 = (bytes: Buffer) => bytes.toString("base64");
const HEAD = Buffer.concat([
  Buffer.from([0x1a, 0x45, 0xdf, 0xa3]),
  Buffer.alloc(20),
]);
const start = (name = "Recording 1", data = base64(HEAD)) =>
  startRecording("v", root, "attachments", name, data);

it("grows past any size that fits in one message", () => {
  const at = start();
  expect(at).toBe("attachments/Recording 1.webm");
  const piece = base64(Buffer.alloc(4 * 1024 * 1024, 7));
  for (let count = 0; count < 9; count += 1) appendRecording("v", at, piece);
  endRecording("v", at, true);
  const size = HEAD.length + 9 * 4 * 1024 * 1024;
  expect(fs.statSync(path.join(root, at)).size).toBe(size);
  expect(() => appendRecording("v", at, piece)).toThrow(/ended/);
  // What the user kept can't be taken away later.
  expect(() => endRecording("v", at, false)).toThrow(/ended/);
  expect(fs.existsSync(path.join(root, at))).toBe(true);
});

it("takes only sound, and never goes on in another file", () => {
  const text = base64(Buffer.from("#!/bin/sh evil"));
  expect(() => start("x", text)).toThrow(/not a recording/);
  expect(() => start("../x")).toThrow(/name/);
  expect(() => startRecording("v", root, "../a", "x", base64(HEAD))).toThrow();
  // The same first bytes are already in the folder.
  const first = start();
  const second = start();
  expect(second).not.toBe(first);
  fs.writeFileSync(path.join(root, "attachments/other.webm"), HEAD);
  expect(() => appendRecording("v", "attachments/other.webm", text)).toThrow(
    /ended/,
  );
  expect(() => endRecording("v", "attachments/other.webm", false)).toThrow();
  expect(() => appendRecording("other", second, text)).toThrow(/ended/);
  // Someone put another file in its place.
  fs.writeFileSync(path.join(root, second), "mine");
  expect(() => appendRecording("v", second, text)).toThrow(/changed/);
  expect(() => endRecording("v", second, false)).toThrow(/changed/);
  expect(fs.readFileSync(path.join(root, second), "utf8")).toBe("mine");
});

it("removes a recording that nobody wants", () => {
  const at = start();
  endRecording("v", at, false);
  expect(fs.existsSync(path.join(root, at))).toBe(false);
});

it("leaves no half piece behind when the disk is full", () => {
  const at = start();
  const file = path.join(root, at);
  const real = fs.appendFileSync;
  vi.spyOn(fs, "appendFileSync").mockImplementationOnce((target) => {
    real(target, "ha");
    throw new Error("No space left");
  });
  const piece = base64(Buffer.from("half and half"));
  expect(() => appendRecording("v", at, piece)).toThrow(/No space/);
  expect(fs.readFileSync(file)).toEqual(HEAD);
  appendRecording("v", at, piece);
  expect(fs.readFileSync(file)).toEqual(
    Buffer.concat([HEAD, Buffer.from("half and half")]),
  );
});

it("reads only sound of the Vault to turn it into text", () => {
  const at = start();
  expect(readSound(root, at)).toEqual(HEAD);
  expect(() => readSound(root, at, 3)).toThrow(/too large/);
  fs.writeFileSync(path.join(root, "secret.md"), "text");
  expect(() => readSound(root, "secret.md")).toThrow(/no sound/);
  expect(() => readSound(root, "../a.webm")).toThrow();
});

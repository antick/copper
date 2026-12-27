import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, expect, it, vi } from "vitest";
import { SPEECH_MODEL } from "../../shared/speech";
import { validateInvocation } from "../../src/lib/copper/command-contract";
import { handleSpeech, SPEECH_COMMANDS, samplesOf } from "./speech";
import { appState } from "./state";

const fork = vi.hoisted(() => vi.fn());
vi.mock("electron", () => ({ utilityProcess: { fork } }));

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "copper-speech-main-"));
appState.dataDir = dir;
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));
const invoke = (command: string, args = {}) =>
  handleSpeech(command, validateInvocation(command, args));
const sound = Buffer.alloc(320).toString("base64");

it("reads only pieces of sound", () => {
  expect([
    ...samplesOf(Buffer.from([1, 0, 255, 255]).toString("base64")),
  ]).toEqual([1, -1]);
  for (const bytes of [0, 3, 30 * 16_000 * 2 + 2])
    expect(() => samplesOf(Buffer.alloc(bytes).toString("base64"))).toThrow(
      "not a piece",
    );
});

it("checks what the page sends", () => {
  expect(SPEECH_COMMANDS.has("write_speech")).toBe(true);
  expect(() => validateInvocation("write_speech", { sound: 1 })).toThrow();
  expect(() =>
    validateInvocation("write_speech", { sound, language: "../x" }),
  ).toThrow();
  expect(() =>
    validateInvocation("download_speech_model", { url: "https://x" }),
  ).toThrow();
});

it("starts nothing without a model, and removes a damaged one", async () => {
  await expect(invoke("write_speech", { sound })).rejects.toThrow(
    "not on this computer",
  );
  expect(fork).not.toHaveBeenCalled();
  const folder = path.join(dir, "speech", SPEECH_MODEL.folder);
  fs.mkdirSync(folder, { recursive: true });
  for (const { name, size } of SPEECH_MODEL.files) {
    const file = path.join(folder, name);
    fs.writeFileSync(file, "");
    fs.truncateSync(file, size);
  }
  expect(await invoke("speech_model")).toEqual({ ready: true });
  fork.mockImplementation(() => {
    let hear: (reply: unknown) => void = () => undefined;
    return {
      on: (event: string, run: typeof hear) => {
        if (event === "message") hear = run;
      },
      postMessage: ({ id }: { id: number }) =>
        setTimeout(() => hear({ id, error: "damaged" })),
      kill: () => undefined,
    };
  });
  await expect(invoke("write_speech", { sound })).rejects.toThrow(
    "Download it again",
  );
  expect(await invoke("speech_model")).toEqual({ ready: false });
});

it("has a hash for every file of one fixed version", () => {
  expect(SPEECH_MODEL.address).toMatch(/^https:.*\/resolve\/[0-9a-f]{40}$/);
  for (const { sha256 } of SPEECH_MODEL.files)
    expect(sha256).toHaveLength(
      crypto.createHash("sha256").digest("hex").length,
    );
});

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { usesSecureStorage } from "../../../shared/assistant";
import {
  followRecapFolders,
  loadAssistantConfig,
  saveAssistantConfig,
  serverUrl,
} from "./config";
import { SecretStore } from "./secrets";

let dir = "";
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "copper-assistant-store-"));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("assistant config", () => {
  it("stays off by default and after a damaged file", () => {
    expect(loadAssistantConfig(dir).provider).toBeNull();
    fs.writeFileSync(path.join(dir, "assistant.json"), "{broken");
    expect(loadAssistantConfig(dir).provider).toBeNull();
  });

  it("saves known values and drops unknown providers and bad routines", () => {
    const routine = {
      id: "r1",
      vaultId: "a".repeat(64),
      cadence: "weekly",
      time: "18:30",
      weekday: 5,
      folder: "Recaps",
      enabled: true,
      created: "2026-12-01T00:00:00.000Z",
    };
    saveAssistantConfig(dir, {
      provider: "deepseek",
      models: { deepseek: " deepseek-flash ", nope: "x" },
      routines: [
        routine,
        { ...routine, id: "r2", time: "25:00" },
        { ...routine, id: "r3", folder: "../outside" },
        { ...routine, id: "r4", folder: "Archive/Recaps" },
      ],
    });
    expect(loadAssistantConfig(dir)).toMatchObject({
      provider: "deepseek",
      models: { deepseek: "deepseek-flash" },
      routines: [routine],
    });
  });

  it("keeps recaps in a renamed folder, for the Vault it is in", () => {
    const [vault, other] = ["a".repeat(64), "b".repeat(64)];
    const routine = (id: string, vaultId: string, folder: string) => ({
      id,
      vaultId,
      cadence: "daily",
      time: "18:00",
      weekday: 0,
      folder,
      enabled: true,
      created: "2026-12-01T00:00:00.000Z",
    });
    saveAssistantConfig(dir, {
      routines: [
        routine("r1", vault, "Recaps"),
        routine("r2", vault, "Recaps/Weekly"),
        routine("r3", vault, "Recapsy"),
        routine("r4", other, "Recaps"),
      ],
    });
    const folders = () =>
      loadAssistantConfig(dir).routines.map(({ folder }) => folder);
    followRecapFolders(dir, vault, "Recaps", "Journal recaps");
    expect(folders()).toEqual([
      "Journal recaps",
      "Journal recaps/Weekly",
      "Recapsy",
      "Recaps",
    ]);
    // A routine with a folder that isn't allowed would be dropped.
    followRecapFolders(dir, vault, "Journal recaps", "Archive/Recaps");
    expect(folders()[0]).toBe("Journal recaps");
  });

  it("allows plain http only on the user's own network", () => {
    expect(serverUrl("http://localhost:11434/")).toBe("http://localhost:11434");
    expect(serverUrl("http://192.168.1.4:8080/v1/")).toBe(
      "http://192.168.1.4:8080/v1",
    );
    expect(serverUrl("https://ai.example.com/v1")).toBe(
      "https://ai.example.com/v1",
    );
    for (const value of [
      "http://ai.example.com",
      "http://8.8.8.8",
      "ftp://localhost",
      "https://user:pass@example.com",
      "localhost:11434",
    ])
      expect(() => serverUrl(value)).toThrow();
  });
});

it("reads secure storage only for providers that use it", () => {
  for (const id of [null, "claude-code", "ollama"] as const)
    expect(usesSecureStorage(id)).toBe(false);
  for (const id of ["chatgpt", "openai", "custom"] as const)
    expect(usesSecureStorage(id)).toBe(true);
});

describe("SecretStore", () => {
  const cipher = (available = true) => ({
    available: () => available,
    encrypt: (text: string) => Buffer.from(text).reverse(),
    decrypt: (data: Buffer) => Buffer.from(data).reverse().toString(),
  });

  it("writes only encrypted data, readable by this user alone", () => {
    const store = new SecretStore(dir, cipher());
    store.update(({ keys }) => {
      keys.openai = "sk-plain";
    });
    const file = path.join(dir, "assistant-credentials.json");
    expect(fs.readFileSync(file, "utf8")).not.toContain("sk-plain");
    if (process.platform !== "win32")
      expect(fs.statSync(file).mode & 0o777).toBe(0o600);
    expect(new SecretStore(dir, cipher()).read().keys.openai).toBe("sk-plain");
  });

  it("never replaces keys it can't read, until they are removed", () => {
    let locked = false;
    const store = new SecretStore(dir, {
      ...cipher(),
      decrypt: (data) => {
        if (locked) throw new Error("denied");
        return cipher().decrypt(data);
      },
    });
    const add = (id: "openai" | "groq") =>
      store.update(({ keys }) => {
        keys[id] = id;
      });
    expect(store.load()).not.toBeNull();
    add("openai");
    locked = true;
    expect(store.load()).toBeNull();
    expect(() => add("groq")).toThrow("Unlock your system’s keychain");
    locked = false;
    expect(store.read().keys).toEqual({ openai: "openai" });
    locked = true;
    store.reset();
    add("groq");
    locked = false;
    expect(store.read().keys).toEqual({ groq: "groq" });
  });

  it("refuses to save without secure storage", () => {
    const store = new SecretStore(dir, cipher(false));
    expect(() => store.update(() => undefined)).toThrow("no secure storage");
    expect(fs.readdirSync(dir)).toEqual([]);
  });
});

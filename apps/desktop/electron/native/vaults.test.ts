import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { canonicalizeDir } from "./path";
import { loadSettings, saveSettings } from "./settings";
import { VaultManager, vaultIdFor } from "./vaults";

const temps: string[] = [];

afterEach(() => {
  for (const dir of temps.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("VaultManager", () => {
  it("open vault uses canonical identity without writing into the vault", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "copper-vault-"));
    temps.push(root);
    const vault = path.join(root, "My Vault");
    fs.mkdirSync(vault);
    const manager = new VaultManager(path.join(root, "config"));
    expect(() => manager.openVault(vault)).toThrow();
    manager.grantSelection(vault);
    const info = manager.openVault(vault);
    expect(info.name).toBe("My Vault");
    expect(info.id).toBe(vaultIdFor(canonicalizeDir(vault)));
    expect(fs.existsSync(path.join(vault, ".copper"))).toBe(false);
    expect(manager.listRecent()).toHaveLength(1);
  });
});

it("never shows another process half of the Vaults or the settings", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "copper-vault-read-"));
  temps.push(root);
  const config = path.join(root, "config");
  const manager = new VaultManager(config);
  const open = (name: string) => {
    fs.mkdirSync(path.join(root, name), { recursive: true });
    manager.grantSelection(path.join(root, name));
    return manager.openVault(path.join(root, name));
  };
  const first = open("first");
  saveSettings(config, { ...loadSettings(config), mcpAccess: "read" });
  const list = path.join(config, "recent-vaults.json");
  // Processes that have the files open while Copper writes them again.
  const readers = [list, path.join(config, "settings.json")].map((file) => ({
    before: fs.readFileSync(file, "utf8"),
    handle: fs.openSync(file, "r"),
  }));
  open("second");
  saveSettings(config, { ...loadSettings(config), mcpAccess: "off" });
  for (const { before, handle } of readers) {
    expect(fs.readFileSync(handle, "utf8")).toBe(before);
    fs.closeSync(handle);
  }
  expect(manager.listRecent()).toHaveLength(2);
  // The Vault that is first already needs no new list.
  open("first");
  const { ino } = fs.statSync(list);
  open("first");
  expect(fs.statSync(list).ino).toBe(ino);
  expect(manager.listRecent()[0]).toEqual(first);
});

it("knows which Vault the window shows", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "copper-vault-shown-"));
  temps.push(root);
  const manager = new VaultManager(path.join(root, "config"));
  const [first, second] = ["first", "second"].map((name) => {
    fs.mkdirSync(path.join(root, name));
    manager.grantSelection(path.join(root, name));
    return manager.openVault(path.join(root, name));
  });
  expect(manager.isShown(second.id)).toBe(true);
  // Still reachable for a late save, but no longer shown.
  expect(manager.get(first.id).id).toBe(first.id);
  expect(manager.isShown(first.id)).toBe(false);
  manager.close(second.id);
  expect(manager.isShown(second.id)).toBe(false);
});

it("reopens a valid recent vault but rejects a root replaced by a link", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "copper-vault-grant-"));
  temps.push(root);
  const original = path.join(root, "original");
  const outside = path.join(root, "outside");
  fs.mkdirSync(original);
  fs.mkdirSync(outside);
  const manager = new VaultManager(path.join(root, "config"));
  manager.grantSelection(original);
  const vault = manager.openVault(original);
  manager.close(vault.id);
  expect(manager.openVault(original).id).toBe(vault.id);
  manager.close(vault.id);
  fs.rmdirSync(original);
  fs.symlinkSync(outside, original);
  expect(() => manager.openVault(original)).toThrow();
  expect(manager.listRecent()).toHaveLength(0);
});

it("captures into the Vault on screen, or the last one used", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "copper-vault-capture-"));
  temps.push(root);
  const config = path.join(root, "config");
  const manager = new VaultManager(config);
  expect(manager.forCapture()).toBeNull();
  const [first, second] = ["first", "second"].map((name) => {
    fs.mkdirSync(path.join(root, name));
    manager.grantSelection(path.join(root, name));
    return manager.openVault(path.join(root, name));
  });
  manager.openVault(first.path);
  expect(manager.forCapture()?.id).toBe(first.id);

  const restarted = new VaultManager(config);
  expect(restarted.forCapture()?.id).toBe(first.id);
  // It can be written to, but the window still shows no Vault.
  expect(restarted.get(first.id).path).toBe(first.path);
  expect(restarted.isShown(first.id)).toBe(false);
  expect(() => restarted.get(second.id)).toThrow();
});

it("reminds about a Vault without opening it, and not once it is closed", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "copper-vault-remind-"));
  temps.push(root);
  const config = path.join(root, "config");
  const manager = new VaultManager(config);
  expect(manager.toRemind()).toBeNull();
  fs.mkdirSync(path.join(root, "one"));
  manager.grantSelection(path.join(root, "one"));
  const vault = manager.openVault(path.join(root, "one"));
  expect(manager.toRemind()?.id).toBe(vault.id);
  manager.close(vault.id);
  expect(manager.toRemind()).toBeNull();
  expect(() => manager.get(vault.id)).toThrow();
  manager.openVault(vault.path);
  expect(manager.toRemind()?.id).toBe(vault.id);

  // Copper started without a window yet.
  const restarted = new VaultManager(config);
  expect(restarted.toRemind()?.id).toBe(vault.id);
  expect(() => restarted.get(vault.id)).toThrow();
});

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AssistantRoutine } from "../../../shared/assistant";
import { CopperError } from "../errors";
import { createJournalEntry } from "../journal/service";
import { RETRY_DELAYS_MS, RoutineRunner } from "./routines";

let root = "";
let db = "";
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  root = fs.mkdtempSync(path.join(os.tmpdir(), "copper-routines-"));
  db = path.join(root, ".index.sqlite");
});
afterEach(() => {
  vi.useRealTimers();
  fs.rmSync(root, { recursive: true, force: true });
});

const at = (day: number, hour: number, minute = 0) =>
  vi.setSystemTime(new Date(2026, 11, day, hour, minute));

function setup(over: Partial<AssistantRoutine> = {}) {
  let routine: AssistantRoutine = {
    id: "r",
    vaultId: "a".repeat(64),
    cadence: "daily",
    time: "18:00",
    weekday: 5,
    folder: "Recaps",
    enabled: true,
    created: new Date(2026, 11, 1).toISOString(),
    lastPeriod: "2026-12-23",
    ...over,
  };
  const generate = vi.fn(async (prompt: { prompt: string }) => ({
    text: `Entries: ${prompt.prompt.match(/<source /g)?.length} [1]`,
    model: "m",
    provider: "ollama" as const,
  }));
  const host = {
    now: () => new Date(),
    routines: () => [routine],
    update: (_id: string, change: Partial<AssistantRoutine>) => {
      routine = { ...routine, ...change };
    },
    vault: vi.fn(() => ({ root, db })),
    generate,
    finished: vi.fn(),
  };
  const runner = new RoutineRunner(host);
  return {
    host,
    generate,
    runner,
    current: () => routine,
    tick: () => runner.tick(),
    runNow: () => runner.runNow(routine),
    notes: () =>
      fs.existsSync(path.join(root, "Recaps"))
        ? fs.readdirSync(path.join(root, "Recaps")).sort()
        : [],
    read: (name: string) =>
      fs.readFileSync(path.join(root, "Recaps", name), "utf8"),
  };
}
const write = (body: string) => createJournalEntry(root, db, body);
const fails = (code: string) => new CopperError(code, "Nope.");

describe("scheduled recaps", () => {
  it("writes one note when due, and nothing before or again", async () => {
    const { tick, notes, host, generate } = setup();
    at(24, 12);
    write("Morning");
    await tick();
    expect(notes()).toEqual([]);
    at(24, 18, 1);
    await tick();
    await tick();
    expect(notes()).toEqual(["Daily recap 2026-12-24.md"]);
    expect(generate).toHaveBeenCalledTimes(1);
    expect(host.finished).toHaveBeenCalledWith(
      expect.anything(),
      "Recaps/Daily recap 2026-12-24.md",
      true,
    );
  });

  it("covers the whole period even after an early recap", async () => {
    const { tick, runNow, notes, read, current } = setup();
    at(24, 12, 30);
    write("Morning");
    await expect(runNow()).resolves.toBe(
      "Recaps/Daily recap 2026-12-24 at 1230.md",
    );
    expect(current().lastPeriod).toBe("2026-12-23");
    at(24, 16);
    write("Afternoon");
    at(24, 18, 1);
    await tick();
    expect(notes()).toEqual([
      "Daily recap 2026-12-24 at 1230.md",
      "Daily recap 2026-12-24.md",
    ]);
    expect(read("Daily recap 2026-12-24 at 1230.md")).toContain("Entries: 1");
    expect(read("Daily recap 2026-12-24.md")).toContain("Entries: 2");
  });

  it("includes an evening entry in the next recap, or in one on request", async () => {
    const { tick, runNow, read } = setup();
    at(24, 17);
    write("Before");
    at(24, 18, 1);
    await tick();
    at(24, 21);
    write("Evening");
    await expect(runNow()).resolves.toBe(
      "Recaps/Daily recap 2026-12-24 at 2100.md",
    );
    at(25, 9);
    write("Next morning");
    at(25, 18, 1);
    await tick();
    expect(read("Daily recap 2026-12-24.md")).toContain("Entries: 1");
    expect(read("Daily recap 2026-12-25.md")).toContain("Entries: 2");
  });

  it("leaves no gap after days when Copper was closed", async () => {
    const { tick, read } = setup();
    at(24, 17);
    write("Before");
    at(24, 18, 1);
    await tick();
    at(24, 20);
    write("Evening before the days off");
    at(28, 9);
    write("Back");
    await tick();
    at(28, 18, 1);
    await tick();
    expect(read("Daily recap 2026-12-24.md")).toContain("Entries: 1");
    // The run at 9:00 writes the missed one; the evening adds the new entry.
    expect(read("Daily recap 2026-12-27.md")).toContain(
      "# Recap 2026-12-24 18:00 to 2026-12-27 18:00",
    );
    expect(read("Daily recap 2026-12-27.md")).toContain("Entries: 1");
    expect(read("Daily recap 2026-12-28.md")).toContain("Entries: 1");
  });

  it("keeps two recaps of one day apart, and never replaces a note", async () => {
    const day = setup();
    const evening = setup({ id: "e", time: "20:00" });
    at(24, 17);
    write("One");
    at(24, 18, 1);
    await day.tick();
    at(24, 19);
    write("Two");
    at(24, 20, 1);
    await evening.tick();
    expect(day.notes()).toEqual([
      "Daily recap 2026-12-24 2000.md",
      "Daily recap 2026-12-24.md",
    ]);
    expect(day.read("Daily recap 2026-12-24.md")).toContain("Entries: 1");
    expect(day.read("Daily recap 2026-12-24 2000.md")).toContain("Entries: 2");

    const mine = path.join(root, "Recaps", "Daily recap 2026-12-25.md");
    fs.writeFileSync(mine, "My own note");
    at(25, 9);
    write("Three");
    at(25, 18, 1);
    await day.tick();
    expect(fs.readFileSync(mine, "utf8")).toBe("My own note");
    expect(day.read("Daily recap 2026-12-25 1800.md")).toContain("Entries: 2");
  });

  it("writes a due recap on request only once", async () => {
    const { runNow, generate, current, tick } = setup({ enabled: false });
    at(24, 17);
    write("One");
    at(24, 20);
    await expect(runNow()).resolves.toBe("Recaps/Daily recap 2026-12-24.md");
    expect(current().lastPeriod).toBe("2026-12-24");
    await expect(runNow()).resolves.toBeNull();
    await tick();
    expect(generate).toHaveBeenCalledTimes(1);
  });

  it("skips a day without entries and a closed Vault", async () => {
    const { tick, host, generate, current } = setup();
    at(24, 18, 1);
    host.vault.mockImplementationOnce(() => {
      throw new Error("closed");
    });
    await tick();
    expect(current().lastPeriod).toBe("2026-12-23");
    await tick();
    expect(current()).toMatchObject({
      lastPeriod: "2026-12-24",
      lastStatus: "empty",
    });
    expect(generate).not.toHaveBeenCalled();
  });
});

describe("failed recaps", () => {
  it("waits longer before each try, then succeeds", async () => {
    const { tick, notes, generate, current } = setup();
    at(24, 17);
    write("One");
    at(24, 18);
    generate.mockRejectedValue(fails("assistant_network"));
    await tick();
    expect(current()).toMatchObject({
      lastStatus: "failed",
      lastPeriod: "2026-12-23",
      lastMessage: "Nope. Copper will try again in 5 minutes.",
    });
    at(24, 18, 4);
    await tick();
    expect(generate).toHaveBeenCalledTimes(1);
    at(24, 18, 5);
    await tick();
    expect(generate).toHaveBeenCalledTimes(2);
    generate.mockResolvedValue({ text: "Ok", model: "m", provider: "ollama" });
    at(24, 18, 20);
    await tick();
    expect(notes()).toEqual(["Daily recap 2026-12-24.md"]);
    expect(current()).toMatchObject({ lastStatus: "done" });
  });

  it("gives up after the last try, and Run now writes that day later", async () => {
    const { tick, runNow, notes, generate, current } = setup();
    at(24, 17);
    write("One");
    at(24, 18);
    generate.mockRejectedValue(fails("assistant_limit"));
    await tick();
    for (const delay of RETRY_DELAYS_MS) {
      vi.setSystemTime(Date.now() + delay);
      await tick();
    }
    expect(generate).toHaveBeenCalledTimes(1 + RETRY_DELAYS_MS.length);
    expect(current()).toMatchObject({ failedPeriod: "2026-12-24" });
    at(24, 23);
    await tick();
    expect(generate).toHaveBeenCalledTimes(1 + RETRY_DELAYS_MS.length);

    at(25, 9);
    generate.mockResolvedValue({ text: "Ok", model: "m", provider: "ollama" });
    await expect(runNow()).resolves.toBe("Recaps/Daily recap 2026-12-24.md");
    expect(notes()).toEqual(["Daily recap 2026-12-24.md"]);
    expect(current().failedPeriod).toBeUndefined();
  });

  it("includes a failed day in the next recap", async () => {
    const { tick, read, generate, current } = setup();
    at(24, 17);
    write("One");
    at(24, 18);
    generate.mockRejectedValueOnce(fails("assistant_auth"));
    await tick();
    expect(current().failedPeriod).toBe("2026-12-24");
    at(25, 9);
    write("Two");
    at(25, 18);
    await tick();
    expect(read("Daily recap 2026-12-25.md")).toContain("Entries: 2");
    expect(current().failedPeriod).toBeUndefined();
  });

  it("starts over when there is too much text", async () => {
    const { tick, notes, generate } = setup();
    at(24, 17);
    write("Huge");
    at(24, 18);
    generate.mockRejectedValueOnce(fails("assistant_input"));
    await tick();
    at(25, 9);
    write("Small");
    at(25, 18);
    await tick();
    expect(notes()).toEqual(["Daily recap 2026-12-25.md"]);
    expect(generate.mock.lastCall?.[0].prompt).not.toContain("Huge");
  });

  it("does not retry a problem only the user can fix", async () => {
    const { tick, generate, current } = setup();
    at(24, 17);
    write("One");
    at(24, 18);
    generate.mockRejectedValue(fails("assistant_auth"));
    await tick();
    at(24, 19);
    await tick();
    expect(generate).toHaveBeenCalledTimes(1);
    expect(current()).toMatchObject({
      lastPeriod: "2026-12-24",
      failedPeriod: "2026-12-24",
    });
  });

  it("skips a recap that was turned off while another was running", async () => {
    const { host, current } = setup();
    let list = [current(), { ...current(), id: "second" }];
    at(24, 12);
    write("Morning");
    at(24, 18, 1);
    const generate = vi.fn(async () => {
      list = list.map((item) =>
        item.id === "second" ? { ...item, enabled: false } : item,
      );
      return { text: "Text", model: "m", provider: "ollama" as const };
    });
    await new RoutineRunner({ ...host, routines: () => list, generate }).tick();
    expect(generate).toHaveBeenCalledTimes(1);
  });
});

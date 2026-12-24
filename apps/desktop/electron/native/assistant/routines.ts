import type {
  AssistantResult,
  AssistantRoutine,
} from "../../../shared/assistant";
import { CopperError } from "../errors";
import { indexFilePath, indexVault } from "../index/indexer";
import { listJournalEntries } from "../journal/service";
import { buildPrompt, type Prompt } from "./prompts";
import {
  duePeriod,
  earlyPeriod,
  entriesIn,
  entrySources,
  findRecap,
  periodEnding,
  periodFromKey,
  type RecapPeriod,
  recapNote,
  recapPath,
  writeRecap,
} from "./recap";

const MINUTE = 60_000;
/** Waits before each new try at a recap that failed for a passing reason. */
export const RETRY_DELAYS_MS = [5 * MINUTE, 15 * MINUTE, 60 * MINUTE];
/** Failures that can pass on their own. Others need the user first. */
const PASSING = new Set([
  "assistant_network",
  "assistant_provider",
  "assistant_limit",
  "assistant_plan_limit",
]);

export interface RoutineHost {
  now: () => Date;
  routines: () => AssistantRoutine[];
  update: (id: string, change: Partial<AssistantRoutine>) => void;
  /** The open Vault's folder and index. Throws when the Vault is closed. */
  vault: (vaultId: string) => { root: string; db: string };
  generate: (prompt: Prompt) => Promise<AssistantResult>;
  /** Called after every run, with the note when one was written. */
  finished: (
    routine: AssistantRoutine,
    path: string | undefined,
    scheduled: boolean,
  ) => void;
}

interface Retry {
  period: string;
  tries: number;
  at: number;
}

/** Decides when recaps run and writes them, one note for each period. */
export class RoutineRunner {
  private readonly active = new Set<string>();
  // Kept in memory: after a restart a period that failed is tried again.
  private readonly retries = new Map<string, Retry>();

  constructor(private readonly host: RoutineHost) {}

  /** Runs every routine that is due in an open Vault. */
  async tick(): Promise<void> {
    for (const routine of this.host.routines()) {
      if (!routine.enabled || this.active.has(routine.id)) continue;
      try {
        this.host.vault(routine.vaultId);
      } catch {
        continue;
      }
      const now = this.host.now();
      const period = duePeriod(routine, now);
      if (!period || routine.lastPeriod === period.key) continue;
      const retry = this.retries.get(routine.id);
      if (retry?.period === period.key && now.getTime() < retry.at) continue;
      await this.run(routine, period, true).catch(() => undefined);
    }
  }

  /**
   * Runs a routine on request. A period that failed comes first. Otherwise it
   * covers the period ending today, as an early recap when the schedule has
   * yet to cover it, so the scheduled one still includes the whole period.
   */
  runNow(routine: AssistantRoutine): Promise<string | null> {
    const now = this.host.now();
    const failed = routine.failedPeriod
      ? periodFromKey(routine.cadence, routine.failedPeriod)
      : null;
    if (failed) return this.run(routine, failed, false);
    const today = periodEnding(routine.cadence, now);
    const covered = duePeriod(routine, now)?.key === today.key;
    return this.run(routine, covered ? today : earlyPeriod(today, now), false);
  }

  private async run(
    routine: AssistantRoutine,
    period: RecapPeriod,
    scheduled: boolean,
  ): Promise<string | null> {
    if (this.active.has(routine.id))
      throw CopperError.invalid("This recap is already running");
    this.active.add(routine.id);
    const settle = (
      lastStatus: AssistantRoutine["lastStatus"],
      lastMessage: string,
      path?: string,
    ) => {
      this.retries.delete(routine.id);
      this.host.update(routine.id, {
        lastStatus,
        lastMessage,
        ...(scheduled ? { lastPeriod: period.key } : {}),
        ...(routine.failedPeriod === period.key
          ? { failedPeriod: undefined }
          : {}),
      });
      this.host.finished(routine, path, scheduled);
    };
    try {
      const { root, db } = this.host.vault(routine.vaultId);
      indexVault(db, root);
      const path = recapPath(routine, period);
      const existing = findRecap(root, db, path, period);
      if (existing) {
        settle("done", `Already written: ${existing}`);
        return existing;
      }
      const sources = entrySources(entriesIn(listJournalEntries(db), period));
      if (!sources.length) {
        settle("empty", `No Journal entries for ${period.label}`);
        return null;
      }
      const answer = await this.host.generate(
        buildPrompt("recap", sources, { period: period.label }),
      );
      // The Vault can close, or another copy of the note appear, meanwhile.
      this.host.vault(routine.vaultId);
      const written = writeRecap(
        root,
        path,
        recapNote(path, period, sources, answer.text, answer.model),
      );
      indexFilePath(db, root, written);
      settle("done", `Wrote ${written}`, written);
      return written;
    } catch (error) {
      this.fail(routine, period, scheduled, error);
      throw error;
    } finally {
      this.active.delete(routine.id);
    }
  }

  private fail(
    routine: AssistantRoutine,
    period: RecapPeriod,
    scheduled: boolean,
    error: unknown,
  ): void {
    const message = error instanceof Error ? error.message : String(error);
    let change: Partial<AssistantRoutine> = { lastMessage: message };
    if (scheduled) {
      const previous = this.retries.get(routine.id);
      const tries = previous?.period === period.key ? previous.tries : 0;
      const delay = PASSING.has((error as { code?: string }).code ?? "")
        ? RETRY_DELAYS_MS[tries]
        : undefined;
      if (delay !== undefined) {
        this.retries.set(routine.id, {
          period: period.key,
          tries: tries + 1,
          at: this.host.now().getTime() + delay,
        });
        change = {
          lastMessage: `${message} Copper will try again in ${delay / MINUTE} minutes.`,
        };
      } else {
        this.retries.delete(routine.id);
        change = {
          lastMessage: `${message} Use Run now to write the recap for ${period.label}.`,
          lastPeriod: period.key,
          failedPeriod: period.key,
        };
      }
    }
    this.host.update(routine.id, { ...change, lastStatus: "failed" });
    this.host.finished(routine, undefined, scheduled);
  }
}

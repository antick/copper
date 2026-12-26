import type {
  AssistantResult,
  AssistantRoutine,
} from "../../../shared/assistant";
import { CopperError } from "../errors";
import { indexFilePath, indexVault } from "../index/indexer";
import { listJournalEntries } from "../journal/service";
import { excludedBy, readVaultAssistant } from "./exclusions";
import { buildPrompt, type Prompt } from "./prompts";
import {
  duePeriod,
  earlyPeriod,
  entriesIn,
  entrySources,
  findRecap,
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
  /** Folder and index of the Vault in the window. Throws for any other. */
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
    for (const { id } of this.host.routines()) {
      // Read again: it can change or go away while another one runs.
      const routine = this.host.routines().find((item) => item.id === id);
      if (!routine?.enabled || this.active.has(routine.id)) continue;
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
   * Runs a routine on request: first a period that failed, then one that is
   * due but not written yet, and otherwise an early recap of everything since
   * the last one, which the next scheduled recap still covers in full.
   */
  runNow(routine: AssistantRoutine): Promise<string | null> {
    const now = this.host.now();
    const due = duePeriod(routine, now);
    const period =
      (routine.failedPeriod
        ? periodFromKey(routine, routine.failedPeriod)
        : null) ??
      (due && routine.lastPeriod !== due.key ? due : null) ??
      earlyPeriod(routine, now);
    return this.run(routine, period, false);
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
        ...(scheduled || duePeriod(routine, this.host.now())?.key === period.key
          ? { lastPeriod: period.key }
          : {}),
        // It starts where the last recap ended, so an earlier failure is in it.
        ...(period.early
          ? {}
          : { coveredTo: period.to.toISOString(), failedPeriod: undefined }),
      });
      this.host.finished(routine, path, scheduled);
    };
    try {
      const { root, db } = this.host.vault(routine.vaultId);
      indexVault(db, root);
      const existing = findRecap(root, db, routine.id, period);
      if (existing) {
        settle("done", `Already written: ${existing}`);
        return existing;
      }
      const rules = readVaultAssistant(root);
      const sources = entrySources(
        entriesIn(listJournalEntries(db), period),
      ).filter(({ path: entry }) => !excludedBy(root, entry, rules));
      if (!sources.length) {
        settle("empty", `No Journal entries for ${period.label}`);
        return null;
      }
      const answer = await this.host.generate(
        buildPrompt("recap", sources, { period: period.label }),
      );
      const path = recapPath(root, routine, period);
      const written = writeRecap(
        root,
        path,
        recapNote(path, routine.id, period, sources, answer.text, answer.model),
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
    // Remembers where a first recap began, so the next one starts there too.
    const coveredTo = routine.coveredTo ?? period.from.toISOString();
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
          coveredTo,
          // Too much text would fail again and again, so start over from here.
          ...((error as { code?: string }).code === "assistant_input"
            ? { coveredTo: period.to.toISOString() }
            : {}),
        };
      }
    }
    this.host.update(routine.id, { ...change, lastStatus: "failed" });
    this.host.finished(routine, undefined, scheduled);
  }
}

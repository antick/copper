import fs from "node:fs";
import path from "node:path";
import { COPPER_DIR } from "../../../shared/task-paths";
import { assertUnlocked } from "../locks";
import { toPosix } from "../path";
import { isJoined, mergeData } from "./merge-data";
import { runGit } from "./run";
import {
  absoluteInVault,
  dirnameAbsolute,
  nextSiblingRelative,
  sidecarSuffix,
} from "./sibling";
import type { GitHostKind, GitRunner } from "./types";

interface UnmergedEntry {
  path: string;
  ours: Buffer | null;
  theirs: Buffer | null;
}

/**
 * Joins Copper's own lists that both sides changed. Git can merge the lines of
 * such a file without a conflict, and still leave the same item in it twice.
 */
export async function joinChangedData(
  root: string,
  runner: GitRunner = runGit,
): Promise<void> {
  const found = await runner(root, ["merge-base", "HEAD", "MERGE_HEAD"], {
    allowFailure: true,
  });
  const base = found.stdout.trim();
  if (found.code !== 0 || !base) return;
  const changed = async (side: string) => {
    const { stdout } = await runner(root, [
      "diff",
      "--name-only",
      "-z",
      "--no-renames",
      base,
      side,
      "--",
      COPPER_DIR,
    ]);
    return stdout.split("\0").filter(isJoined);
  };
  const theirs = new Set(await changed("MERGE_HEAD"));
  for (const file of await changed("HEAD")) {
    if (!theirs.has(file)) continue;
    const merged = mergeData(
      file,
      await show(root, `${base}:${file}`, runner),
      await show(root, `HEAD:${file}`, runner),
      await show(root, `MERGE_HEAD:${file}`, runner),
    );
    // A list that is damaged on one side stays as Git left it.
    if (merged === undefined) continue;
    writeVaultFile(root, file, Buffer.from(merged));
    await runner(root, ["add", "--", file]);
  }
}

export async function applyKeepBoth(
  root: string,
  host: GitHostKind,
  runner: GitRunner = runGit,
  /** The locks from before the merge. The remote can have added some. */
  withLocks: <T>(work: () => T) => T = (work) => work(),
): Promise<string[]> {
  const entries = await unmergedEntries(root, runner);
  const suffix = sidecarSuffix(host);
  const siblings: string[] = [];
  for (const entry of entries) {
    const { ours, theirs } = entry;
    const sibling = nextSiblingRelative(root, entry.path, suffix);
    if (ours) {
      withLocks(() => writeVaultFile(root, entry.path, ours));
      await runner(root, ["add", "--", entry.path]);
    } else {
      withLocks(() => removeIfPresent(root, entry.path));
      await runner(root, ["rm", "-f", "--", entry.path], {
        allowFailure: true,
      });
    }
    if (theirs) {
      withLocks(() => writeVaultFile(root, sibling, theirs));
      await runner(root, ["add", "--", sibling]);
      siblings.push(sibling);
    }
  }
  return siblings;
}

async function unmergedEntries(
  root: string,
  runner: GitRunner,
): Promise<UnmergedEntry[]> {
  const listed = await runner(root, ["ls-files", "-u", "-z"], {
    allowFailure: true,
  });
  if (listed.code !== 0 || !listed.stdout) {
    return [];
  }
  const paths = new Set<string>();
  for (const record of listed.stdout.split("\0")) {
    if (!record.trim()) continue;
    const tab = record.indexOf("\t");
    if (tab === -1) continue;
    paths.add(record.slice(tab + 1));
  }
  const entries: UnmergedEntry[] = [];
  for (const filePath of paths) {
    entries.push({
      path: toPosix(filePath),
      ours: await show(root, `:2:${filePath}`, runner),
      theirs: await show(root, `:3:${filePath}`, runner),
    });
  }
  return entries;
}

async function show(
  root: string,
  file: string,
  runner: GitRunner,
): Promise<Buffer | null> {
  const result = await runner(root, ["show", file], {
    allowFailure: true,
    binary: true,
  });
  if (result.code !== 0) {
    return null;
  }
  return result.stdoutBuffer ?? Buffer.from(result.stdout);
}

function writeVaultFile(
  root: string,
  relativeFile: string,
  bytes: Buffer,
): void {
  const absolute = absoluteInVault(root, relativeFile);
  assertUnlocked(absolute);
  fs.mkdirSync(path.dirname(absolute), { recursive: true });
  fs.mkdirSync(dirnameAbsolute(root, relativeFile), { recursive: true });
  fs.writeFileSync(absolute, bytes);
}

function removeIfPresent(root: string, relativeFile: string): void {
  const absolute = absoluteInVault(root, relativeFile);
  if (fs.existsSync(absolute)) {
    assertUnlocked(absolute);
    fs.unlinkSync(absolute);
  }
}

import fs from "node:fs";
import path from "node:path";
import { assertUnlocked } from "../locks";
import { toPosix } from "../path";
import { mergeData } from "./merge-data";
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
  base: Buffer | null;
  ours: Buffer | null;
  theirs: Buffer | null;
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
    const merged = mergeData(entry.path, entry.base, ours, theirs);
    if (merged !== undefined) {
      writeVaultFile(root, entry.path, Buffer.from(merged));
      await runner(root, ["add", "--", entry.path]);
      continue;
    }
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
      base: await showStage(root, filePath, 1, runner),
      ours: await showStage(root, filePath, 2, runner),
      theirs: await showStage(root, filePath, 3, runner),
    });
  }
  return entries;
}

async function showStage(
  root: string,
  filePath: string,
  stage: 1 | 2 | 3,
  runner: GitRunner,
): Promise<Buffer | null> {
  const result = await runner(root, ["show", `:${stage}:${filePath}`], {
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

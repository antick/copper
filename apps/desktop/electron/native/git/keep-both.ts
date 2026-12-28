import fs from "node:fs";
import path from "node:path";
import { LOCKS_FILE } from "../../../shared/locks";
import { assertUnlocked } from "../locks";
import { toPosix } from "../path";
import { isJoined, type Moves, mergeData, REVIEW_FILE } from "./merge-data";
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

/**
 * Joins Copper's own lists that both sides changed. Git can merge the lines of
 * such a file without a conflict, and still leave the same item in it twice.
 * Locks and reviews follow a file that one side renamed.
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
    ]);
    return stdout.split("\0").filter(isJoined);
  };
  /** What a side renamed in the folder of a Vault, as paths of that Vault. */
  const movesOf = async (side: string, vault: string): Promise<Moves> => {
    const { stdout } = await runner(root, [
      "diff",
      "--name-status",
      "-z",
      "--find-renames",
      "--diff-filter=R",
      base,
      side,
    ]);
    const names = new Map<string, string>();
    const parts = stdout.split("\0");
    // Each rename is its score, the old path and the new one.
    for (let at = 0; at + 2 < parts.length; at += 3) {
      const [, from, to] = parts.slice(at, at + 3);
      if (from.startsWith(vault) && to.startsWith(vault))
        names.set(from.slice(vault.length), to.slice(vault.length));
    }
    if (!names.size) return { names, files: [], before: [] };
    const filesOf = async (version: string) => {
      const all = await runner(root, [
        "ls-tree",
        "-r",
        "-z",
        "--name-only",
        "--full-tree",
        version,
      ]);
      return all.stdout
        .split("\0")
        .filter((file) => file.length > vault.length && file.startsWith(vault))
        .map((file) => file.slice(vault.length));
    };
    return { names, files: await filesOf(side), before: await filesOf(base) };
  };
  const ours = new Set(await changed("HEAD"));
  const theirs = new Set(await changed("MERGE_HEAD"));
  for (const file of new Set([...ours, ...theirs])) {
    const twice = ours.has(file) && theirs.has(file);
    // A lock from one side also has to follow a rename on the other one.
    if (!twice && !file.endsWith(LOCKS_FILE)) continue;
    // Git moved the list with its folder, and joined it there.
    const listed = await runner(root, ["ls-files", "-z", "--", file]);
    if (!listed.stdout) continue;
    const kind = [LOCKS_FILE, REVIEW_FILE].find((name) => file.endsWith(name));
    const vault = kind && file.slice(0, -kind.length);
    const renames =
      vault === undefined
        ? undefined
        : {
            ours: await movesOf("HEAD", vault),
            theirs: await movesOf("MERGE_HEAD", vault),
          };
    const sides = [
      await show(root, `${base}:${file}`, runner),
      await show(root, `HEAD:${file}`, runner),
      await show(root, `MERGE_HEAD:${file}`, runner),
    ] as const;
    if (!twice) {
      const [changedSide, moves] = ours.has(file)
        ? [sides[1], renames?.theirs]
        : [sides[2], renames?.ours];
      if (!changedSide || !moves?.names.size) continue;
    }
    const merged = mergeData(file, ...sides, renames);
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
    const { base, ours, theirs } = entry;
    // One of Copper's own lists is of no use under another name. This one is in
    // a folder that was renamed, so it was not joined before.
    const list =
      theirs && isJoined(entry.path)
        ? ours
          ? mergeData(entry.path, base, ours, theirs)
          : theirs
        : undefined;
    if (list !== undefined) {
      writeVaultFile(root, entry.path, Buffer.from(list));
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
      base: await show(root, `:1:${filePath}`, runner),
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

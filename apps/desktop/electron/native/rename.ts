import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { linkExcerpt } from "../../shared/note-links";
import { followBoardRename } from "./boards";
import { CopperError } from "./errors";
import { readFile, renamePath, saveFile } from "./files/service";
import { isIndexReady } from "./index/db";
import { refreshVaultIndex } from "./index/indexer";
import { followLibraryRename } from "./library/library";
import {
  assertMovable,
  assertUnlocked,
  isLockError,
  isLocked,
  sameLocks,
} from "./locks";
import {
  followLinkRename,
  type LinkEdit,
  type LinkPreview,
  type LinkRename,
} from "./note-links";
import { normalizeRelative, resolveInVault } from "./path";

export interface RenameResult extends LinkRename {
  path: string;
  unchecked: boolean;
  /** Locked notes, whose links still lead to the old name. */
  locked: string[];
  undo?: string;
}

interface Undo {
  token: string;
  root: string;
  from: string;
  to: string;
  stamp: string;
  edits: Pick<LinkEdit, "source" | "place" | "contents" | "hash">[];
}

// Keep only the last operation, in memory. It can have moved several items one
// after the other. Never accept replacement text from IPC.
let kept: Undo[] = [];

/** Whether the moved item is still as the rename left it. */
function untouched(undo: Undo): boolean {
  try {
    return stamp(undo.root, undo.to) === undo.stamp;
  } catch {
    return false;
  }
}

/**
 * Changes links while other undo steps wait. Their items can hold some of these
 * links, and Copper's own changes must not end their undo.
 */
function changingLinks(change: () => void): void {
  const valid = kept.filter(untouched);
  change();
  kept = valid.flatMap((undo) => {
    try {
      return [{ ...undo, stamp: stamp(undo.root, undo.to) }];
    } catch {
      return [];
    }
  });
}

function stamp(root: string, relative: string) {
  const digest = createHash("sha256");
  function visit(file: string) {
    const stat = fs.lstatSync(file, { bigint: true });
    digest.update(
      JSON.stringify([
        file,
        String(stat.ino),
        String(stat.size),
        String(stat.ctimeNs),
        String(stat.mtimeNs),
      ]),
    );
    if (stat.isDirectory())
      for (const name of fs.readdirSync(file).sort())
        visit(path.join(file, name));
  }
  visit(resolveInVault(root, relative));
  return digest.digest("hex");
}

function plan(
  root: string,
  dbPath: string,
  from: string,
  to: string,
  refresh: boolean,
) {
  const preview: LinkPreview = { edits: [], unchecked: false };
  let failed = 0;
  try {
    if (refresh || !isIndexReady(dbPath)) refreshVaultIndex(dbPath, root);
    failed = followLinkRename(root, dbPath, from, to, (edit) =>
      preview.edits.push(edit),
    );
  } catch {
    preview.unchecked = true;
  }
  try {
    followLibraryRename(root, dbPath, from, to, preview);
    followBoardRename(root, from, to, preview);
  } catch {
    preview.unchecked = true;
  }
  const locked = sameLocks()(() =>
    preview.edits
      .map(({ source }) => source)
      .filter((source) => isLocked(root, source)),
  );
  return {
    ...preview,
    edits: preview.edits.filter(({ source }) => !locked.includes(source)),
    locked,
    failed,
  };
}

function reviewKey(
  root: string,
  from: string,
  to: string,
  planResult: ReturnType<typeof plan>,
) {
  const digest = createHash("sha256");
  digest.update(
    JSON.stringify([
      stamp(root, from),
      to,
      planResult.failed,
      planResult.unchecked,
      planResult.locked,
    ]),
  );
  for (const edit of planResult.edits)
    digest.update(JSON.stringify([edit.source, edit.hash, edit.next]));
  return digest.digest("hex");
}

export function previewRename(
  root: string,
  dbPath: string,
  from: string,
  to: string,
) {
  from = normalizeRelative(from);
  to = normalizeRelative(to);
  assertRenamable(root, from, to);
  const changes = plan(root, dbPath, from, to, true);
  return {
    review: reviewKey(root, from, to, changes),
    updated: changes.edits.map((edit) => edit.source),
    examples: changes.edits.map((edit) =>
      linkExcerpt(edit.contents, edit.next),
    ),
    failed: changes.failed,
    unchecked: changes.unchecked,
    locked: changes.locked,
  };
}

/** Says so before a review, instead of after it. */
function assertRenamable(root: string, from: string, to: string) {
  assertMovable(resolveInVault(root, from));
  assertUnlocked(resolveInVault(root, to));
}

function finish(root: string, dbPath: string, result: RenameResult) {
  try {
    if (result.updated.length) refreshVaultIndex(dbPath, root);
  } catch {
    // The next scan repairs the index.
  }
  return result;
}

/**
 * Recompute the reviewed changes before moving anything. `after` is the undo
 * token of an earlier rename that belongs to the same action.
 */
export function renameWithLinks(
  root: string,
  dbPath: string,
  from: string,
  to: string,
  review?: string,
  after?: string,
): RenameResult {
  from = normalizeRelative(from);
  to = normalizeRelative(to);
  const changes = plan(root, dbPath, from, to, review !== undefined);
  if (review !== undefined && review !== reviewKey(root, from, to, changes))
    throw CopperError.invalid("The files changed. Review the rename again.");
  const result: RenameResult = {
    path: renamePath(root, from, to),
    updated: [],
    failed: changes.failed,
    unchecked: changes.unchecked,
    locked: changes.locked,
  };
  if (!after || !kept.some(({ token }) => token === after)) kept = [];
  const edits: Undo["edits"] = [];
  changingLinks(() =>
    sameLocks()(() => {
      for (const { source, place, contents, next, hash } of changes.edits) {
        try {
          const saved = saveFile(root, place, next, hash);
          edits.push({ source, place, contents, hash: saved.hash });
          result.updated.push(place);
        } catch {
          result.failed++;
        }
      }
    }),
  );
  finish(root, dbPath, result);
  if (review !== undefined) {
    try {
      const token = randomUUID();
      kept = [
        ...kept,
        { root, from, to, edits, stamp: stamp(root, to), token },
      ];
      // The notice expires after 12 seconds. Allow time for a pending flush,
      // then release any captured note text even if no other rename follows.
      setTimeout(() => {
        // The steps before it belong to the same action.
        if (kept.at(-1)?.token === token) kept = [];
      }, 60_000).unref();
      result.undo = token;
    } catch {
      // A moved item that cannot be inspected is unsafe to undo.
    }
  }
  return result;
}

export function undoRename(
  root: string,
  dbPath: string,
  from: string,
  to: string,
  token: string,
): RenameResult {
  const undo = kept.find((item) => item.token === token);
  if (
    !undo ||
    undo.root !== root ||
    undo.from !== to ||
    undo.to !== from ||
    stamp(root, from) !== undo.stamp ||
    undo.edits.some((edit) => readFile(root, edit.place)[1].hash !== edit.hash)
  )
    throw CopperError.invalid(
      "The files changed or Undo expired. No files were moved.",
    );
  const result: RenameResult = {
    path: renamePath(root, from, to),
    updated: [],
    failed: 0,
    unchecked: false,
    locked: [],
  };
  kept = kept.filter((item) => item !== undo);
  changingLinks(() =>
    sameLocks()(() => {
      for (const edit of undo.edits) {
        try {
          saveFile(root, edit.source, edit.contents, edit.hash);
          result.updated.push(edit.source);
        } catch (error) {
          if (isLockError(error)) result.locked.push(edit.source);
          else result.failed++;
        }
      }
    }),
  );
  return finish(root, dbPath, result);
}

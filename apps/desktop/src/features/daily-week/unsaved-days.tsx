import { useQueryClient } from "@tanstack/react-query";
import { useState, useSyncExternalStore } from "react";
import { showNotice } from "@/components/shell/notice";
import { changeNote } from "@/features/library/change-note";
import { copper } from "@/lib/copper";
import { indexSavedFile } from "@/lib/copper/index-saved";
import { messageOf } from "@/lib/message-of";
import { DOCUMENT_NOT_FOUND_CODE } from "../../../shared/document-save";

/** Text of a day that could not be saved. It stays until it is in a note. */
interface UnsavedDay {
  text: string;
  /** What stands before the text in the note. */
  start: string;
  /** What the note says when it is still as Copper wrote it last. */
  file?: string;
}

const PREFIX = "copper:unsaved-day:";
const startOf = (vaultId: string) => `${PREFIX}${vaultId}:`;
/** For when the browser storage is full or turned off. */
const memory = new Map<string, UnsavedDay>();
/** The days on the page that show their own text. */
const owners = new Map<string, object>();
/** Text that is being put in its note from the list. */
const saving = new Set<string>();
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
const changed = () => {
  for (const listener of listeners) listener();
};

export function unsavedDay(
  vaultId: string,
  path: string,
): UnsavedDay | undefined {
  const key = startOf(vaultId) + path;
  let kept: string | null = null;
  try {
    kept = localStorage.getItem(key);
    return memory.get(key) ?? (kept ? JSON.parse(kept) : undefined);
  } catch {
    // Text that was changed by hand is still text.
    return memory.get(key) ?? (kept ? { text: kept, start: "" } : undefined);
  }
}

/** Lets a day show the text that is kept for it, unless the list has it. */
export function claimDay(vaultId: string, path: string, owner: object) {
  const key = startOf(vaultId) + path;
  if (!owners.has(key) && freeDay(vaultId, path)) {
    owners.set(key, owner);
    changed();
  }
}
/** From now on the list shows what this day still has. */
export function releaseDay(vaultId: string, path: string, owner: object) {
  const key = startOf(vaultId) + path;
  if (owners.get(key) !== owner) return;
  owners.delete(key);
  changed();
}
/** The kept text that a day can show, which is not one that the list saves. */
export function freeDay(vaultId: string, path: string, owner?: object) {
  const key = startOf(vaultId) + path;
  const other = owners.has(key) && owners.get(key) !== owner;
  return other || saving.has(key) ? undefined : unsavedDay(vaultId, path);
}

/**
 * Keeps the text of a day, or forgets it. Blank text is nothing to keep. With
 * an owner, that day shows the text and not the list.
 */
export function keepDay(
  vaultId: string,
  path: string,
  day?: UnsavedDay,
  owner?: object,
) {
  const key = startOf(vaultId) + path;
  if (owner && day?.text.trim()) owners.set(key, owner);
  else owners.delete(key);
  memory.delete(key);
  try {
    localStorage.removeItem(key);
    if (day?.text.trim()) localStorage.setItem(key, JSON.stringify(day));
  } catch {
    if (day?.text.trim()) memory.set(key, day);
  }
  changed();
}

const pathsFrom = (keys: Iterable<string>, start: string) =>
  [...keys].flatMap((key) =>
    key.startsWith(start) ? [key.slice(start.length)] : [],
  );

/** The notes of a Vault with text that is not saved. */
function unsavedPaths(vaultId: string): string[] {
  const start = startOf(vaultId);
  const paths = pathsFrom(memory.keys(), start);
  try {
    paths.push(...pathsFrom(Object.keys(localStorage), start));
  } catch {
    // Only the memory holds text then.
  }
  return paths.sort();
}

/**
 * The notes that stop a change of files in one Vault, or a restart. Text in
 * the browser storage is still there after a restart.
 */
export const blockingDays = (vaultId?: string): string[] =>
  vaultId === undefined
    ? pathsFrom(memory.keys(), PREFIX).map((rest) =>
        rest.slice(rest.indexOf(":") + 1),
      )
    : // The list can only save a text that does not stop it.
      unsavedPaths(vaultId).filter(
        (path) => !saving.has(startOf(vaultId) + path),
      );

export const notSaved = (path: string) =>
  new Error(
    `“${path}” is not saved yet. Open the week of daily notes, and save or clear it.`,
  );

/** Puts the text of a day below what the note already says. */
export const joinDay = (start: string, text: string) =>
  `${start}${start && !start.endsWith("\n") ? "\n" : ""}${text}`;

/**
 * What stands before the text of the user in the note. A note that is still
 * as Copper wrote it has no more than the beginning of the text.
 */
export function startIn(contents: string, { text, start, file }: UnsavedDay) {
  const own =
    contents === file ||
    (contents.length >= start.length &&
      joinDay(start, text).startsWith(contents));
  return own ? start : contents;
}

/**
 * Text that no day on the page shows. It is from another week, from before the
 * folder or the names of daily notes changed, or came back with Undo.
 */
export function UnsavedDays({ vaultId }: { vaultId: string }) {
  const left = JSON.parse(
    useSyncExternalStore(subscribe, () =>
      JSON.stringify(
        unsavedPaths(vaultId).filter(
          (path) => !owners.has(startOf(vaultId) + path),
        ),
      ),
    ),
  ) as string[];
  return left.length ? (
    <section className="copper-week-unsaved" aria-label="Text not saved yet">
      {left.map((path) => (
        <UnsavedText key={path} vaultId={vaultId} path={path} />
      ))}
    </section>
  ) : null;
}

function UnsavedText({ vaultId, path }: { vaultId: string; path: string }) {
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const day = unsavedDay(vaultId, path);
  if (!day) return null;

  async function save(day: UnsavedDay) {
    const key = startOf(vaultId) + path;
    setBusy(true);
    setProblem("");
    saving.add(key);
    try {
      // The note can be open in an editor.
      await changeNote(client, vaultId, path, (contents) =>
        joinDay(startIn(contents, day), day.text),
      ).catch(async (cause: { code?: string }) => {
        if (cause.code !== DOCUMENT_NOT_FOUND_CODE) throw cause;
        const contents = joinDay(day.start, day.text);
        await copper.files.createFile(vaultId, path, contents);
        await indexSavedFile(vaultId, path);
      });
      keepDay(vaultId, path);
      await client.invalidateQueries({ queryKey: ["vault", vaultId] });
    } catch (cause) {
      setProblem(`Couldn’t save the note: ${messageOf(cause)}`);
      setBusy(false);
    } finally {
      saving.delete(key);
      changed();
    }
  }

  return (
    <article aria-label={path}>
      <p>
        This text for <strong>{path}</strong> is not saved yet.
      </p>
      <pre>{day.text}</pre>
      {problem ? <p role="alert">{problem}</p> : null}
      <button
        type="button"
        className="copper-text-button"
        disabled={busy}
        onClick={() => void save(day)}
      >
        Save the note
      </button>
      <button
        type="button"
        className="copper-text-button"
        disabled={busy}
        onClick={() => {
          keepDay(vaultId, path);
          showNotice({
            text: "The text is discarded.",
            action: {
              label: "Undo",
              run: () => keepDay(vaultId, path, day),
            },
          });
        }}
      >
        Discard
      </button>
    </article>
  );
}

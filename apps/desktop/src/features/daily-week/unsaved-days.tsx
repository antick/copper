import { useQueryClient } from "@tanstack/react-query";
import { useLayoutEffect, useRef, useSyncExternalStore } from "react";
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
/** Text that is on its way into its note. */
const saving = new Set<string>();
/** Why the last save of a text failed. */
const problems = new Map<string, string>();
/** The text that gets the cursor next, and its distance from the end. */
let focusNext: { key: string; fromEnd: number } | undefined;

let version = 0;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
function changed() {
  version += 1;
  for (const listener of listeners) listener();
}

function unsavedDay(vaultId: string, path: string): UnsavedDay | undefined {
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

/** Keeps the text of a day, or forgets it. Blank text is nothing to keep. */
function keepDay(vaultId: string, path: string, day?: UnsavedDay) {
  const key = startOf(vaultId) + path;
  memory.delete(key);
  try {
    localStorage.removeItem(key);
    if (day?.text.trim()) localStorage.setItem(key, JSON.stringify(day));
  } catch {
    if (day?.text.trim()) memory.set(key, day);
  }
  changed();
}

/** Puts text in the list, below what the list already has for this day. */
export function addUnsavedDay(
  vaultId: string,
  path: string,
  day: UnsavedDay,
  {
    problem = "",
    cursorFromEnd,
  }: { problem?: string; cursorFromEnd?: number } = {},
) {
  if (!day.text.trim()) return;
  const key = startOf(vaultId) + path;
  problems.set(key, problem);
  if (cursorFromEnd !== undefined) focusNext = { key, fromEnd: cursorFromEnd };
  const before = unsavedDay(vaultId, path);
  if (!before) return keepDay(vaultId, path, day);
  // The later one knows best what is in the note.
  const { start, file } = day.file === undefined ? before : day;
  const text = joinDay(before.text, day.text);
  keepDay(vaultId, path, { text, start, file });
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
export function blockingDays(vaultId?: string): string[] {
  if (vaultId === undefined)
    return pathsFrom(memory.keys(), PREFIX).map((rest) =>
      rest.slice(rest.indexOf(":") + 1),
    );
  // The list could save nothing if its own texts stopped it.
  return pathsFrom(saving, startOf(vaultId)).length
    ? []
    : unsavedPaths(vaultId);
}

export const notSaved = (path: string) =>
  new Error(
    `“${path}” is not saved yet. Open the week of daily notes, and save or discard it.`,
  );

/** Puts the text of a day below what the note already says. */
export const joinDay = (start: string, text: string) =>
  `${start}${start && !start.endsWith("\n") ? "\n" : ""}${text}`;

/**
 * The note with the text in it once. A note that is still as Copper wrote it
 * has no more than the beginning of the text.
 */
function withDay(contents: string, { text, start, file }: UnsavedDay) {
  const own =
    contents === file ||
    (contents.length >= start.length &&
      joinDay(start, text).startsWith(contents));
  return joinDay(own ? start : contents, text);
}

/** All text that could not be saved, also of days that are not on the page. */
export function UnsavedDays({ vaultId }: { vaultId: string }) {
  useSyncExternalStore(subscribe, () => version);
  const paths = unsavedPaths(vaultId);
  return paths.length ? (
    <section className="copper-week-unsaved" aria-label="Text not saved yet">
      {paths.map((path) => (
        <UnsavedText key={path} vaultId={vaultId} path={path} />
      ))}
    </section>
  ) : null;
}

function UnsavedText({ vaultId, path }: { vaultId: string; path: string }) {
  const client = useQueryClient();
  const field = useRef<HTMLTextAreaElement>(null);
  const key = startOf(vaultId) + path;
  useLayoutEffect(() => {
    const input = field.current;
    if (!input || focusNext?.key !== key) return;
    const at = Math.max(0, input.value.length - focusNext.fromEnd);
    focusNext = undefined;
    input.focus();
    input.setSelectionRange(at, at);
  });
  const day = unsavedDay(vaultId, path);
  if (!day) return null;
  const busy = saving.has(key);
  const problem = problems.get(key);

  async function save(day: UnsavedDay) {
    let saved = joinDay(day.start, day.text);
    saving.add(key);
    problems.delete(key);
    changed();
    try {
      // The note can be open in an editor.
      await changeNote(client, vaultId, path, (contents) => {
        saved = withDay(contents, day);
        return saved;
      }).catch(async (cause: { code?: string }) => {
        if (cause.code !== DOCUMENT_NOT_FOUND_CODE) throw cause;
        await copper.files.createFile(vaultId, path, saved);
        await indexSavedFile(vaultId, path);
      });
      // More text of the day can have failed in the meantime.
      const now = unsavedDay(vaultId, path)?.text ?? "";
      const text = now.slice(joinDay(day.text, "").length);
      keepDay(vaultId, path, { text, start: saved, file: saved });
      await client.invalidateQueries({ queryKey: ["vault", vaultId] });
    } catch (cause) {
      problems.set(key, `Couldn’t save the note: ${messageOf(cause)}`);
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
      <textarea
        ref={field}
        aria-label={`Unsaved text for ${path}`}
        rows={1}
        value={day.text}
        readOnly={busy}
        onChange={(event) =>
          keepDay(vaultId, path, { ...day, text: event.target.value })
        }
      />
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
              run: () => addUnsavedDay(vaultId, path, day),
            },
          });
        }}
      >
        Discard
      </button>
    </article>
  );
}

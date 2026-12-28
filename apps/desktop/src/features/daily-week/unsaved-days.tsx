import { useQueryClient } from "@tanstack/react-query";
import { useState, useSyncExternalStore } from "react";
import { showNotice } from "@/components/shell/notice";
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
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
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

/** Keeps the text of a day, or forgets it. Blank text is nothing to keep. */
export function keepDay(vaultId: string, path: string, day?: UnsavedDay) {
  const key = startOf(vaultId) + path;
  memory.delete(key);
  try {
    localStorage.removeItem(key);
    if (day?.text.trim()) localStorage.setItem(key, JSON.stringify(day));
  } catch {
    if (day?.text.trim()) memory.set(key, day);
  }
  for (const listener of listeners) listener();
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
    : unsavedPaths(vaultId);

export const notSaved = (path: string) =>
  new Error(
    `“${path}” is not saved yet. Open the week of daily notes, and save or clear it.`,
  );

/** Puts the text of a day below what the note already says. */
export const joinDay = (start: string, text: string) =>
  `${start}${start && !start.endsWith("\n") ? "\n" : ""}${text}`;

/**
 * Text that belongs to no day on the page. It is from another week, or from
 * before the folder or the names of daily notes changed.
 */
export function UnsavedDays({
  vaultId,
  shown,
}: {
  vaultId: string;
  /** The notes of the days on the page, which show their own text. */
  shown: readonly string[];
}) {
  const paths = JSON.parse(
    useSyncExternalStore(subscribe, () =>
      JSON.stringify(unsavedPaths(vaultId)),
    ),
  ) as string[];
  const left = paths.filter((path) => !shown.includes(path));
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

  async function save({ text, start, file }: UnsavedDay) {
    setBusy(true);
    setProblem("");
    try {
      const now = await copper.files
        .read(vaultId, path)
        .catch((cause: { code?: string }) => {
          if (cause.code === DOCUMENT_NOT_FOUND_CODE) return null;
          throw cause;
        });
      if (now) {
        const [contents, { hash }] = now;
        const next = joinDay(contents === file ? start : contents, text);
        if (next !== contents)
          await copper.files.save(vaultId, path, next, hash);
      } else await copper.files.createFile(vaultId, path, joinDay(start, text));
      keepDay(vaultId, path);
      await indexSavedFile(vaultId, path);
      await client.invalidateQueries({ queryKey: ["vault", vaultId] });
    } catch (cause) {
      setProblem(`Couldn’t save the note: ${messageOf(cause)}`);
      setBusy(false);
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

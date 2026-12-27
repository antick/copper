import type { EditorView } from "@codemirror/view";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { showNotice } from "@/components/shell/notice";
import { dailyNoteStart } from "@/features/daily-week/daily-note";
import { CopperEditor } from "@/features/editor/copper-editor";
import { fileKeys } from "@/features/editor/file-keys";
import { useSettings } from "@/features/settings/settings-provider";
import { TemplateCanceled } from "@/features/templates/template-questions";
import { copper } from "@/lib/copper";
import type { FlushDocumentsDetail } from "@/lib/copper/events";
import type { DiskRevision } from "@/lib/copper/files";
import { indexSavedFile } from "@/lib/copper/index-saved";
import { messageOf } from "@/lib/message-of";
import { DOCUMENT_NOT_FOUND_CODE } from "../../../shared/document-save";

/** Text of days that could not be saved. It stays until it is in a note. */
const PREFIX = "copper:unsaved-day:";
const keyOf = (vaultId: string, path: string) => `${PREFIX}${vaultId}:${path}`;
/** For when the browser storage is full or turned off. */
const memory = new Map<string, string>();
function unsavedText(key: string): string {
  try {
    return memory.get(key) ?? localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}
/** Keeps the text. Blank text is nothing to keep. */
function keepText(key: string, text: string) {
  memory.delete(key);
  try {
    if (text.trim()) localStorage.setItem(key, text);
    else localStorage.removeItem(key);
  } catch {
    memory.set(key, text.trim() ? text : "");
  }
}
export const hasUnsavedDay = (vaultId: string, path: string) =>
  unsavedText(keyOf(vaultId, path)) !== "";

const notSaved = (path: string) =>
  new Error(
    `“${path}” is not saved yet. Open the week of daily notes, and save or clear it.`,
  );

// As for other notes, Copper does not close or restart over unsaved text.
window.addEventListener("copper:flush-documents", (event) => {
  const { detail } = event as CustomEvent<FlushDocumentsDetail>;
  const start = `${PREFIX}${detail.vaultId === undefined ? "" : `${detail.vaultId}:`}`;
  let keys = [...memory.keys()];
  try {
    keys = keys.concat(Object.keys(localStorage));
  } catch {
    // Only the memory holds text then.
  }
  const left = keys.find((key) => key.startsWith(start) && unsavedText(key));
  if (left)
    detail.enqueue(
      Promise.reject(
        notSaved(left.slice(left.indexOf(":", PREFIX.length) + 1)),
      ),
    );
});

const NOT_YET = "The note is not saved yet.";

/** The same day, at the time of now, for the times in a template. */
function atTimeOfNow(day: Date): Date {
  const now = new Date();
  return new Date(
    day.getFullYear(),
    day.getMonth(),
    day.getDate(),
    now.getHours(),
    now.getMinutes(),
  );
}

/**
 * A day without a note. The first letter makes the note, and an editor takes
 * over from the field once it is ready. Until then every letter stays here.
 */
export function NewDay({
  vaultId,
  path,
  day,
  label,
  focused,
  livePreview,
  onStart,
  onOpen,
}: {
  vaultId: string;
  path: string;
  day: Date;
  label: string;
  focused: boolean;
  livePreview: boolean;
  /** The user wrote something, so this stays in place of a plain editor. */
  onStart: () => void;
  onOpen: (path: string) => void;
}) {
  const client = useQueryClient();
  const settings = useSettings();
  const field = useRef<HTMLTextAreaElement>(null);
  const key = keyOf(vaultId, path);
  const [value, setValue] = useState(() => unsavedText(key));
  const [made, setMade] = useState(false);
  const [ready, setReady] = useState(false);
  const [problem, setProblem] = useState(value ? NOT_YET : "");
  /** What the field says now, also after the page closed. */
  const typed = useRef(value);
  const start = useRef("");
  const live = useRef(true);
  const work = useRef<Promise<void>>(undefined);
  /** What the file says, and whether it is a new one from here. */
  const written = useRef<[string, DiskRevision]>(undefined);
  const created = useRef(false);
  const saving = useRef<Promise<void>>(Promise.resolve());
  const editor = useRef<EditorView>(undefined);
  const composing = useRef(false);

  const whole = () => {
    const before = start.current;
    return `${before}${before && !before.endsWith("\n") ? "\n" : ""}${typed.current}`;
  };

  /** Saves the field on top of the file, when it says more than the file. */
  function saveField() {
    // Two saves at once would look like a change from outside.
    saving.current = saving.current
      .catch(() => undefined)
      .then(async () => {
        while (written.current && written.current[0] !== whole()) {
          const contents = whole();
          const [, { hash }] = written.current;
          written.current = [
            contents,
            await copper.files.save(vaultId, path, contents, hash),
          ];
        }
      });
    return saving.current;
  }

  async function make() {
    try {
      const file = await copper.files.read(vaultId, path);
      // Another program can have made the note since the page looked.
      if (!created.current) start.current = file[0];
      written.current = file;
    } catch (cause) {
      if ((cause as { code?: string }).code !== DOCUMENT_NOT_FOUND_CODE)
        throw cause;
      start.current = await dailyNoteStart(
        vaultId,
        settings,
        path,
        atTimeOfNow(day),
      );
      await copper.files.createFile(vaultId, path, whole());
      created.current = true;
      written.current = await copper.files.read(vaultId, path);
    }
    // The editor saves what comes from now on. Without a page there is none.
    if (!created.current || !live.current) await saveField();
    keepText(key, "");
    client.setQueryData(fileKeys.detail(vaultId, path), written.current);
    setMade(true);
    await indexSavedFile(vaultId, path);
    await client.invalidateQueries({ queryKey: ["vault", vaultId] });
  }

  function begin() {
    if (work.current) return;
    setProblem("");
    onStart();
    work.current = make().catch((cause: unknown) => {
      work.current = undefined;
      keepText(key, typed.current);
      const text =
        cause instanceof TemplateCanceled
          ? NOT_YET
          : `Couldn’t save the note: ${messageOf(cause)}`;
      setProblem(text);
      if (!live.current) showNotice({ text });
    });
  }

  /** Gives the text and the cursor to the editor in one step. */
  function handOver() {
    const view = editor.current;
    const input = field.current;
    if (!view || !input || composing.current) return;
    // The editor counts every line ending as one letter.
    const text = whole().replace(/\r\n?/g, "\n");
    const at = text.length - typed.current.length + input.selectionEnd;
    view.dispatch({
      ...(view.state.doc.toString() === text
        ? {}
        : { changes: { from: 0, to: view.state.doc.length, insert: text } }),
      selection: { anchor: Math.min(at, text.length) },
    });
    editor.current = undefined;
    written.current = undefined;
    if (document.activeElement === input) view.focus();
    setReady(true);
  }

  const leave = useEffectEvent(() => {
    // The page closes before the editor has the text.
    void saveField().catch((cause: unknown) => {
      keepText(key, typed.current);
      showNotice({ text: `Couldn’t save the note: ${messageOf(cause)}` });
    });
  });
  useEffect(() => {
    live.current = true;
    const flush = (event: Event) => {
      const { detail } = event as CustomEvent<FlushDocumentsDetail>;
      if (
        work.current &&
        (detail.vaultId === undefined || detail.vaultId === vaultId)
      )
        detail.enqueue(
          work.current.then(() => {
            if (hasUnsavedDay(vaultId, path)) throw notSaved(path);
          }),
        );
    };
    window.addEventListener("copper:flush-documents", flush);
    return () => {
      live.current = false;
      leave();
      window.removeEventListener("copper:flush-documents", flush);
    };
  }, [vaultId, path]);

  return (
    <>
      {ready ? null : (
        <textarea
          ref={field}
          className="copper-week-new"
          aria-label={label}
          placeholder="Write something…"
          rows={1}
          value={value}
          onCompositionStart={() => {
            composing.current = true;
          }}
          onCompositionEnd={(event) => {
            composing.current = false;
            typed.current = event.currentTarget.value;
            if (typed.current.trim() && !problem) begin();
            handOver();
          }}
          onChange={(event) => {
            typed.current = event.target.value;
            setValue(event.target.value);
            if (problem) keepText(key, event.target.value);
            // A note that failed waits for the button.
            if (typed.current.trim() && !composing.current && !problem) begin();
          }}
        />
      )}
      {problem ? (
        <p role="alert" className="copper-week-problem">
          {problem}{" "}
          <button
            type="button"
            className="copper-text-button"
            onClick={begin}
            disabled={!value.trim()}
          >
            Save the note
          </button>
        </p>
      ) : null}
      {made ? (
        <div className={ready ? undefined : "copper-week-loading"}>
          <CopperEditor
            vaultId={vaultId}
            path={path}
            fileKind="markdown"
            livePreviewEnabled={livePreview}
            focused={focused}
            onLink={onOpen}
            onReady={(view) => {
              editor.current = view;
              handOver();
            }}
          />
        </div>
      ) : null}
    </>
  );
}

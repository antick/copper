import type { EditorView } from "@codemirror/view";
import { useQueryClient } from "@tanstack/react-query";
import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { showNotice } from "@/components/shell/notice";
import { dailyNoteStart } from "@/features/daily-week/daily-note";
import {
  blockingDays,
  claimDay,
  freeDay,
  joinDay,
  keepDay,
  notSaved,
  startIn,
  unsavedDay,
} from "@/features/daily-week/unsaved-days";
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

const NOT_YET = "The note is not saved yet.";

// As for other notes, Copper does not close or restart over unsaved text.
window.addEventListener("copper:flush-documents", (event) => {
  const { detail } = event as CustomEvent<FlushDocumentsDetail>;
  const [left] = blockingDays(detail.vaultId);
  if (left !== undefined) detail.enqueue(Promise.reject(notSaved(left)));
});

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
  owner,
  onStart,
  onClear,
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
  /** Nothing is left here to save. */
  onClear: () => void;
  /** Stands for this day where unsaved text is kept. */
  owner: object;
  onOpen: (path: string) => void;
}) {
  const client = useQueryClient();
  const settings = useSettings();
  const field = useRef<HTMLTextAreaElement>(null);
  const [kept] = useState(() => freeDay(vaultId, path, owner));
  /** Whether the text that is kept for this day is the one from here. */
  const mine = useRef(kept !== undefined);
  const [value, setValue] = useState(kept?.text ?? "");
  const [made, setMade] = useState(false);
  const [ready, setReady] = useState(false);
  const [problem, setProblem] = useState(value ? NOT_YET : "");
  /** What the field says now, also after the page closed. */
  const typed = useRef(value);
  const start = useRef(kept?.start ?? "");
  const live = useRef(true);
  const work = useRef<Promise<void>>(undefined);
  /** What the file says, and whether it is a new one from here. */
  const written = useRef<[string, DiskRevision]>(undefined);
  const created = useRef(false);
  /** The last contents of the file that came from here. */
  const own = useRef(kept?.file);
  const saving = useRef<Promise<void>>(Promise.resolve());
  const editor = useRef<EditorView>(undefined);
  const composing = useRef(false);

  const whole = () => joinDay(start.current, typed.current);
  const now = () => ({
    text: typed.current,
    start: start.current,
    file: own.current,
  });
  /** Keeps the text for this day, or for the list when the day is gone. */
  function keep() {
    // Text that came back meanwhile stays, above the new one.
    const other = mine.current ? undefined : unsavedDay(vaultId, path);
    if (other && typed.current.trim()) {
      typed.current = joinDay(other.text, typed.current);
      setValue(typed.current);
    }
    if (other && !typed.current.trim()) return;
    keepDay(vaultId, path, now(), live.current ? owner : undefined);
    mine.current = typed.current.trim() !== "";
  }
  /** Only the text of this day is saved now. */
  function forget() {
    if (mine.current) keepDay(vaultId, path);
    mine.current = false;
  }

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
          own.current = contents;
        }
      });
    return saving.current;
  }

  async function make() {
    try {
      const file = await copper.files.read(vaultId, path);
      // Another program can have made the note since the page looked.
      start.current = startIn(file[0], now());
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
      const contents = whole();
      await copper.files.createFile(vaultId, path, contents);
      created.current = true;
      own.current = contents;
      written.current = await copper.files.read(vaultId, path);
    }
    // The editor saves what comes from now on. Without a page there is none.
    if (!created.current || !live.current) await saveField();
    forget();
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
      keep();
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
    if (!written.current) return;
    void saveField().then(forget, (cause: unknown) => {
      keep();
      showNotice({ text: `Couldn’t save the note: ${messageOf(cause)}` });
    });
  });
  useLayoutEffect(() => {
    if (mine.current) claimDay(vaultId, path, owner);
  }, [vaultId, path, owner]);
  const hide = useEffectEvent(() => {
    // The window closes, and the first save is not done or the editor not ready.
    if (work.current && !ready && typed.current.trim()) keep();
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
            if (blockingDays(detail.vaultId).includes(path))
              throw notSaved(path);
          }),
        );
    };
    window.addEventListener("copper:flush-documents", flush);
    window.addEventListener("pagehide", hide);
    return () => {
      live.current = false;
      window.removeEventListener("pagehide", hide);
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
            if (problem) keep();
            if (problem && !typed.current.trim() && !composing.current) {
              setProblem("");
              onClear();
            }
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

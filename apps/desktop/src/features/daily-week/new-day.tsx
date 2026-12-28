import type { EditorView } from "@codemirror/view";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { showNotice } from "@/components/shell/notice";
import { dailyNoteStart } from "@/features/daily-week/daily-note";
import {
  addUnsavedDay,
  blockingDays,
  joinDay,
  notSaved,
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
  onStart,
  onFail,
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
  /** The list of unsaved text has the text now, so the day begins again. */
  onFail: () => void;
  onOpen: (path: string) => void;
}) {
  const client = useQueryClient();
  const settings = useSettings();
  const field = useRef<HTMLTextAreaElement>(null);
  const [value, setValue] = useState("");
  const [made, setMade] = useState(false);
  const [ready, setReady] = useState(false);
  /** What the field says now, also after the page closed. */
  const typed = useRef("");
  const start = useRef("");
  const live = useRef(true);
  const work = useRef<Promise<void>>(undefined);
  /** What the file says, and whether it is a new one from here. */
  const written = useRef<[string, DiskRevision]>(undefined);
  const created = useRef(false);
  /** The last contents of the file that came from here. */
  const own = useRef<string>(undefined);
  const saving = useRef<Promise<void>>(Promise.resolve());
  const editor = useRef<EditorView>(undefined);
  const composing = useRef(false);
  /** The window closes, and the text is already kept for the next start. */
  const closing = useRef(false);

  const whole = () => joinDay(start.current, typed.current);
  /** Hands the text to the list of unsaved text, with the cursor. */
  function giveUp(cause: unknown) {
    const day = {
      text: typed.current,
      start: start.current,
      file: own.current,
    };
    const input = field.current;
    const cursorFromEnd =
      input && document.activeElement === input
        ? input.value.length - input.selectionEnd
        : undefined;
    const problem =
      cause instanceof TemplateCanceled
        ? ""
        : `Couldn’t save the note: ${messageOf(cause)}`;
    // The list has it from now on, so leaving has nothing to save.
    written.current = undefined;
    if (!closing.current)
      addUnsavedDay(vaultId, path, day, { problem, cursorFromEnd });
    if (live.current) onFail();
    else showNotice({ text: problem || "The note is not saved yet." });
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
      start.current = file[0];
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
    client.setQueryData(fileKeys.detail(vaultId, path), written.current);
    setMade(true);
    // The text is safe now, whatever the lists do.
    await indexSavedFile(vaultId, path)
      .then(() => client.invalidateQueries({ queryKey: ["vault", vaultId] }))
      .catch(() => undefined);
  }

  function begin() {
    if (work.current) return;
    onStart();
    work.current = make().catch(giveUp);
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
    void saveField().catch(giveUp);
  });
  const hide = useEffectEvent(() => {
    // The window closes, and the first save is not done or the editor not ready.
    if (work.current && !ready && typed.current.trim()) {
      closing.current = true;
      addUnsavedDay(vaultId, path, {
        text: typed.current,
        start: start.current,
        file: own.current,
      });
    }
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
            if (typed.current.trim()) begin();
            handOver();
          }}
          onChange={(event) => {
            typed.current = event.target.value;
            setValue(event.target.value);
            if (typed.current.trim() && !composing.current) begin();
          }}
        />
      )}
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

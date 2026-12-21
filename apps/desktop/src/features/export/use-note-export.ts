import { useCallback, useEffect, useRef, useState } from "react";
import {
  exportNote,
  type NoteExportFormat,
} from "@/features/export/note-export";

export const EXPORT_NOTE_EVENT = "copper:export-note";

export interface NoteExportMessage {
  tone: "status" | "error";
  text: string;
}

const LABEL: Record<NoteExportFormat, string> = { pdf: "PDF", html: "HTML" };
const MESSAGE_MS = 5000;

/** Export notes and keep one short outcome message for the editor pane. */
export function useNoteExport(vaultId?: string) {
  const [message, setMessage] = useState<NoteExportMessage | null>(null);
  const [busy, setBusy] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const running = useRef(false);

  const show = useCallback((next: NoteExportMessage) => {
    window.clearTimeout(timer.current);
    setMessage(next);
    timer.current = window.setTimeout(() => setMessage(null), MESSAGE_MS);
  }, []);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const run = useCallback(
    async (path: string | undefined, format: NoteExportFormat) => {
      if (!vaultId || !path || running.current) return;
      running.current = true;
      setBusy(true);
      show({ tone: "status", text: `Exporting ${LABEL[format]}…` });
      try {
        const result = await exportNote(vaultId, path, format);
        show(
          result === "saved"
            ? { tone: "status", text: `${LABEL[format]} export saved.` }
            : { tone: "status", text: "Export canceled." },
        );
      } catch (error) {
        show({
          tone: "error",
          text: `Couldn’t export the note${
            error instanceof Error && error.message ? `: ${error.message}` : "."
          }`,
        });
      } finally {
        running.current = false;
        setBusy(false);
      }
    },
    [show, vaultId],
  );

  return { run, message, busy, dismiss: () => setMessage(null) };
}

export function requestNoteExport(format: NoteExportFormat) {
  window.dispatchEvent(
    new CustomEvent<NoteExportFormat>(EXPORT_NOTE_EVENT, { detail: format }),
  );
}

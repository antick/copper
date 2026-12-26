import type { EditorView } from "@codemirror/view";
import { useQueryClient } from "@tanstack/react-query";
import { Mic, Pause, Play, Square, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { IconButton } from "@/components/ui/icon-button";
import { attachmentPlace } from "@/features/editor/attachment-place";
import {
  listenForRecording,
  pauseRecording,
  setNoteWriter,
  startRecording,
  stopRecording,
  useRecording,
} from "@/features/editor/recording";
import { changeNote } from "@/features/library/change-note";
import { useSettings } from "@/features/settings/settings-provider";
import { fileStem } from "@/lib/paths";

const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

/** Starts recordings for a note in an editor, and puts them where the cursor is. */
export function RecordingTarget({
  vaultId,
  path,
  view,
  focused,
}: {
  vaultId: string;
  path: string;
  view: EditorView;
  focused: boolean;
}) {
  const { attachmentFolder } = useSettings();
  const latest = useRef({ vaultId, path, view, focused, attachmentFolder });
  latest.current = { vaultId, path, view, focused, attachmentFolder };
  useEffect(
    () =>
      listenForRecording(
        () => {
          const { vaultId, path, focused, attachmentFolder } = latest.current;
          if (!focused) return false;
          void startRecording({
            vaultId,
            path,
            folder: attachmentPlace(attachmentFolder, path),
          });
          return true;
        },
        (request) => {
          const { vaultId, path, view } = latest.current;
          if (
            request.vaultId !== vaultId ||
            request.path !== path ||
            !view.dom.isConnected ||
            view.state.readOnly
          )
            return false;
          view.dispatch(view.state.replaceSelection(request.text), {
            userEvent: "input.paste",
            scrollIntoView: true,
          });
          return true;
        },
      ),
    [],
  );
  return null;
}

/** The recording of this window. It ends when the Vault does. */
export function RecordingBar({ vaultId }: { vaultId: string }) {
  const queryClient = useQueryClient();
  const { phase, seconds, note } = useRecording();
  useEffect(() => {
    setNoteWriter((vaultId, path, text) =>
      changeNote(queryClient, vaultId, path, (contents) =>
        contents.trim() ? `${contents.trimEnd()}\n\n${text}\n` : `${text}\n`,
      ),
    );
  }, [queryClient]);
  useEffect(
    () => window.copperDesktop?.on("recording:finish", () => stopRecording()),
    [],
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: Another Vault ends the recording.
  useEffect(() => () => stopRecording(), [vaultId]);

  if (phase === "off") return null;
  const saving = phase === "saving";
  const paused = phase === "paused";
  return (
    <section className="copper-recording" aria-label="Recording">
      <Mic size={15} aria-hidden data-live={phase === "on" || undefined} />
      <span role="timer">{saving ? "Saving…" : clock(seconds)}</span>
      {note ? (
        <span className="copper-recording-note" title={note.path}>
          {fileStem(note.path)}
        </span>
      ) : null}
      <IconButton
        label={paused ? "Go on recording" : "Pause recording"}
        disabled={saving}
        onClick={pauseRecording}
      >
        {paused ? <Play size={14} /> : <Pause size={14} />}
      </IconButton>
      <IconButton
        label="Stop and put it in the note"
        disabled={saving}
        onClick={() => stopRecording()}
      >
        <Square size={13} />
      </IconButton>
      <IconButton
        label="Throw the recording away"
        disabled={saving}
        onClick={() => stopRecording(false)}
      >
        <X size={15} />
      </IconButton>
    </section>
  );
}

import type { EditorView } from "@codemirror/view";
import { Mic, Pause, Play, Square, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { showNotice } from "@/components/shell/notice";
import { IconButton } from "@/components/ui/icon-button";
import { attachmentPlace } from "@/features/editor/attachment-place";
import { waitForDocumentWrite } from "@/features/editor/document-write-lock";
import { useSettings } from "@/features/settings/settings-provider";
import { copper } from "@/lib/copper";
import { messageOf } from "@/lib/message-of";
import { bytesToBase64 } from "@/reader/export-document";
import { localDay } from "../../../shared/local-day";

const EVENT = "copper:record-sound";
export const requestRecording = () =>
  window.dispatchEvent(new CustomEvent(EVENT));

/** Speech stays clear at this rate, and an hour fits in an attachment. */
const BITS = 48_000;
const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

/** Records sound and puts it in the note where the cursor is. */
export function RecordingBar({
  vaultId,
  path,
  view,
}: {
  vaultId: string;
  path: string;
  view: EditorView;
}) {
  const settings = useSettings();
  const recorder = useRef<MediaRecorder | null>(null);
  const keep = useRef(true);
  const [state, setState] = useState<"off" | "on" | "paused" | "saving">("off");
  const [seconds, setSeconds] = useState(0);
  const latest = useRef({ settings, vaultId, path, view });
  latest.current = { settings, vaultId, path, view };

  useEffect(() => {
    let live = true;
    async function start() {
      if (recorder.current) return;
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch {
        showNotice({
          text: "Copper can’t use the microphone. Allow it in the settings of your system.",
        });
        return;
      }
      const release = () => {
        for (const track of stream.getTracks()) track.stop();
      };
      if (!live) return release();
      const parts: Blob[] = [];
      const now = new MediaRecorder(stream, { audioBitsPerSecond: BITS });
      recorder.current = now;
      keep.current = true;
      now.ondataavailable = ({ data }) => parts.push(data);
      now.onstop = () => {
        release();
        recorder.current = null;
        if (!keep.current || !parts.length) return setState("off");
        setState("saving");
        void save(new Blob(parts)).then(
          () => setState("off"),
          (cause: unknown) => {
            setState("off");
            showNotice({
              text: `Couldn’t save the recording: ${messageOf(cause)}`,
            });
          },
        );
      };
      now.start(1000);
      setSeconds(0);
      setState("on");
    }
    async function save(sound: Blob) {
      const { settings, vaultId, path } = latest.current;
      const time = new Date().toTimeString().slice(0, 8).replaceAll(":", ".");
      const saved = await copper.files.saveRecording(
        vaultId,
        attachmentPlace(settings.attachmentFolder, path),
        `Recording ${localDay()} ${time}`,
        bytesToBase64(new Uint8Array(await sound.arrayBuffer())),
      );
      await waitForDocumentWrite(vaultId, path);
      const { view } = latest.current;
      if (!live || !view.dom.isConnected) {
        showNotice({ text: `The recording is in ${saved}.` });
        return;
      }
      view.dispatch(view.state.replaceSelection(`![[${saved}]]`), {
        userEvent: "input.paste",
        scrollIntoView: true,
      });
    }
    const listen = () => void start();
    window.addEventListener(EVENT, listen);
    return () => {
      live = false;
      window.removeEventListener(EVENT, listen);
      // What was recorded is saved, also when the note closes.
      if (recorder.current && recorder.current.state !== "inactive")
        recorder.current.stop();
    };
  }, []);
  useEffect(() => {
    if (state !== "on") return;
    const timer = setInterval(() => setSeconds((past) => past + 1), 1000);
    return () => clearInterval(timer);
  }, [state]);

  if (state === "off") return null;
  return (
    <section className="copper-recording" aria-label="Recording">
      <Mic size={15} aria-hidden data-live={state === "on" || undefined} />
      <span role="timer">
        {state === "saving" ? "Saving…" : clock(seconds)}
      </span>
      <IconButton
        label={state === "paused" ? "Go on recording" : "Pause recording"}
        disabled={state === "saving"}
        onClick={() => {
          if (state === "paused") recorder.current?.resume();
          else recorder.current?.pause();
          setState(state === "paused" ? "on" : "paused");
        }}
      >
        {state === "paused" ? <Play size={14} /> : <Pause size={14} />}
      </IconButton>
      <IconButton
        label="Stop and put it in the note"
        disabled={state === "saving"}
        onClick={() => recorder.current?.stop()}
      >
        <Square size={13} />
      </IconButton>
      <IconButton
        label="Throw the recording away"
        disabled={state === "saving"}
        onClick={() => {
          keep.current = false;
          recorder.current?.stop();
        }}
      >
        <X size={15} />
      </IconButton>
    </section>
  );
}

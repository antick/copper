/** One recording for the whole window. It goes on while other notes open. */

import { useSyncExternalStore } from "react";
import { showNotice } from "@/components/shell/notice";
import { waitForDocumentWrite } from "@/features/editor/document-write-lock";
import { copper } from "@/lib/copper";
import { flushOpenDocuments } from "@/lib/copper/events";
import { messageOf } from "@/lib/message-of";
import { bytesToBase64 } from "@/reader/export-document";
import { localDay } from "../../../shared/local-day";

/** Speech stays clear at this rate: about 20 MB for each hour. */
const BITS = 48_000;
/** Seconds of sound that wait before they are written to the file. */
const EVERY = 5;
/** The most that goes to the file at once, when writing failed for a while. */
const PIECE = 4 * 1024 * 1024;

export interface RecordingNote {
  vaultId: string;
  path: string;
  /** Folder for the file. */
  folder: string;
}
interface Recording {
  phase: "off" | "on" | "paused" | "saving";
  seconds: number;
  /** The note that gets the recording. */
  note?: RecordingNote;
}

const OFF: Recording = { phase: "off", seconds: 0 };
let now = OFF;
const listeners = new Set<() => void>();
function show(next: Recording) {
  const active = next.phase !== "off";
  // The window stays open until the sound and its link are saved.
  if (active !== (now.phase !== "off"))
    window.copperDesktop?.setRecording?.(active);
  now = next;
  for (const listener of listeners) listener();
}
export const useRecording = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => now,
  );

let recorder: MediaRecorder | undefined;
let keep = true;
/** Changes when a start is taken back while the system still asks. */
let asked = 0;

/** Writes sound to a new file in the order in which it comes. */
function soundFile(note: RecordingNote) {
  const time = new Date().toTimeString().slice(0, 8).replaceAll(":", ".");
  const name = `Recording ${localDay()} ${time}`;
  let waiting = new Blob();
  let work: Promise<unknown> = Promise.resolve();
  let path: string | undefined;
  async function write() {
    while (waiting.size) {
      const piece = waiting.slice(0, PIECE);
      const data = bytesToBase64(new Uint8Array(await piece.arrayBuffer()));
      if (path) await copper.files.appendRecording(note.vaultId, path, data);
      else
        path = await copper.files.startRecording(
          note.vaultId,
          note.folder,
          name,
          data,
        );
      // What failed stays here for the next try.
      waiting = waiting.slice(piece.size);
    }
  }
  return {
    add(sound: Blob) {
      waiting = new Blob([waiting, sound]);
    },
    flush() {
      const next = work.catch(() => undefined).then(write);
      work = next;
      return next;
    },
    path: () => path,
    async end(wanted: boolean) {
      await work.catch(() => undefined);
      if (path) await copper.files.endRecording(note.vaultId, path, wanted);
    },
  };
}

export async function startRecording(note: RecordingNote) {
  if (now.phase !== "off" || recorder) return;
  asked += 1;
  const mine = asked;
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
  if (mine !== asked) return release();
  const file = soundFile(note);
  const own = new MediaRecorder(stream, { audioBitsPerSecond: BITS });
  recorder = own;
  keep = true;
  let parts = 0;
  let warned = false;
  own.ondataavailable = ({ data }) => {
    if (!keep) return;
    file.add(data);
    parts += 1;
    if (own.state === "inactive" || (parts % EVERY && file.path())) return;
    file.flush().catch((cause: unknown) => {
      if (warned) return;
      warned = true;
      showNotice({
        text: `Couldn’t write the recording, and Copper tries again: ${messageOf(cause)}`,
      });
    });
  };
  const timer = setInterval(() => {
    if (now.phase === "on") show({ ...now, seconds: now.seconds + 1 });
  }, 1000);
  own.onstop = () => {
    clearInterval(timer);
    release();
    recorder = undefined;
    show({ ...now, phase: "saving" });
    void finish(file, note)
      .catch((cause: unknown) =>
        showNotice({
          text: `Couldn’t save the recording: ${messageOf(cause)}`,
        }),
      )
      .finally(() => show(OFF));
  };
  own.start(1000);
  show({ phase: "on", seconds: 0, note });
}

async function finish(file: ReturnType<typeof soundFile>, note: RecordingNote) {
  if (!keep) return file.end(false);
  let failed = "";
  await file.flush().catch((cause: unknown) => {
    failed = messageOf(cause);
  });
  const path = file.path();
  if (!path) {
    if (failed) throw new Error(failed);
    return;
  }
  await file.end(true).catch(() => undefined);
  if (failed)
    showNotice({
      text: `Couldn’t write the end of the recording: ${failed}. The rest is in ${path}.`,
    });
  // The note can have another name by now.
  const placed = await putInNote(now.note ?? note, `![[${path}]]`);
  if (!placed && !failed) showNotice({ text: `The recording is in ${path}.` });
}

/** Follows the note of the recording, or a folder around it, to a new place. */
export function moveRecording(vaultId: string, from: string, to: string) {
  const { note } = now;
  if (
    note?.vaultId === vaultId &&
    (note.path === from || note.path.startsWith(`${from}/`))
  )
    show({
      ...now,
      note: { ...note, path: to + note.path.slice(from.length) },
    });
}

export function stopRecording(wanted = true) {
  asked += 1;
  if (!recorder || recorder.state === "inactive") return;
  keep = wanted;
  recorder.stop();
}
export function pauseRecording() {
  if (!recorder) return;
  const paused = now.phase === "paused";
  if (paused) recorder.resume();
  else recorder.pause();
  show({ ...now, phase: paused ? "on" : "paused" });
}

const START = "copper:record-sound";
const INSERT = "copper:insert-recording";
interface Asked {
  /** Set by the editor that takes the request. */
  taken: boolean;
}
export interface InsertRequest extends Asked {
  vaultId: string;
  path: string;
  text: string;
}

/** Asks the editor with the cursor to start a recording for its note. */
export function requestRecording() {
  if (now.phase !== "off") return;
  const detail: Asked = { taken: false };
  window.dispatchEvent(new CustomEvent(START, { detail }));
  if (!detail.taken)
    showNotice({ text: "Open a note first. The recording goes into it." });
}

/** What puts text in a note without an editor. The host of the window sets it. */
let writeNote:
  | ((vaultId: string, path: string, text: string) => Promise<unknown>)
  | undefined;
export function setNoteWriter(writer: typeof writeNote) {
  writeNote = writer;
}

async function putInNote({ vaultId, path }: RecordingNote, text: string) {
  await waitForDocumentWrite(vaultId, path);
  const detail: InsertRequest = { vaultId, path, text, taken: false };
  window.dispatchEvent(new CustomEvent(INSERT, { detail }));
  if (detail.taken) {
    await flushOpenDocuments(vaultId).catch(() => undefined);
    return true;
  }
  // The note is not open anymore, or it is open for reading.
  return Boolean(
    writeNote &&
      (await writeNote(vaultId, path, text).then(
        () => true,
        () => false,
      )),
  );
}

/** Lets an editor take the requests. Returns how to stop. */
export function listenForRecording(
  start: () => boolean,
  insert: (request: InsertRequest) => boolean,
) {
  const listen =
    <Detail extends Asked>(run: (detail: Detail) => boolean) =>
    (event: Event) => {
      const { detail } = event as CustomEvent<Detail>;
      if (!detail.taken) detail.taken = run(detail);
    };
  const onStart = listen(start);
  const onInsert = listen(insert);
  window.addEventListener(START, onStart);
  window.addEventListener(INSERT, onInsert);
  return () => {
    window.removeEventListener(START, onStart);
    window.removeEventListener(INSERT, onInsert);
  };
}

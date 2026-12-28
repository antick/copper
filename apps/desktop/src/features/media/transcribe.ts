/** Turns one recording at a time into text. It goes on while other notes open. */
import type { QueryClient } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { showNotice } from "@/components/shell/notice";
import { changeNote } from "@/features/library/change-note";
import {
  hasTranscript,
  transcriptOf,
  withTranscript,
} from "@/features/media/transcript";
import { requestApp } from "@/lib/app-requests";
import { copper } from "@/lib/copper";
import { flushOpenDocuments } from "@/lib/copper/events";
import { messageOf } from "@/lib/message-of";
import { fileStem } from "@/lib/paths";
import { bytesToBase64 } from "@/reader/export-document";
import { lockAround, lockedMessage } from "../../../shared/locks";
import {
  SPEECH_MODEL_SIZE,
  SPEECH_RATE,
  SPEECH_WINDOW_SECONDS,
  type SpokenPart,
} from "../../../shared/speech";

export interface Transcribing {
  phase: "off" | "asking" | "downloading" | "preparing" | "writing";
  vaultId: string;
  recording: string;
  note: string;
  language?: string;
  /** From 0 to 1, of the download or of the recording. */
  part: number;
}
const OFF: Transcribing = {
  phase: "off",
  vaultId: "",
  recording: "",
  note: "",
  part: 0,
};
let now = OFF;
/** Changes with each run, so that a stopped one writes nothing. */
let run = 0;
const listeners = new Set<() => void>();
function show(next: Partial<Transcribing>) {
  now = { ...now, ...next };
  for (const listener of listeners) listener();
}
const current = () => now;
export const useTranscribing = () =>
  useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, current);

const POLL_MS = 400;
/** Shorter pieces are only the end of a sound. */
const LEAST_SECONDS = 0.4;

/** The recording as one channel at the rate of the model. */
async function soundOf(vaultId: string, path: string): Promise<Float32Array> {
  const bytes = await copper.speech.readSound(vaultId, path);
  const context = new OfflineAudioContext(1, 1, SPEECH_RATE);
  let sound: AudioBuffer;
  try {
    // The decoder takes the memory, so it gets a copy of just these bytes.
    sound = await context.decodeAudioData(Uint8Array.from(bytes).buffer);
  } catch {
    throw new Error("this computer can’t read the sound of the file");
  }
  const mixed = sound.getChannelData(0);
  for (let channel = 1; channel < sound.numberOfChannels; channel++) {
    const other = sound.getChannelData(channel);
    for (let at = 0; at < mixed.length; at++) mixed[at] += other[at];
  }
  if (sound.numberOfChannels > 1)
    for (let at = 0; at < mixed.length; at++)
      mixed[at] /= sound.numberOfChannels;
  return mixed;
}

function encoded(sound: Float32Array): string {
  const samples = Int16Array.from(sound, (value) =>
    Math.round(Math.max(-1, Math.min(1, value)) * 32_767),
  );
  return bytesToBase64(new Uint8Array(samples.buffer));
}

async function listen(
  sound: Float32Array,
  wanted: string | undefined,
  own: number,
): Promise<SpokenPart[]> {
  const parts: SpokenPart[] = [];
  const language = wanted;
  let start = 0;
  while (sound.length - start > LEAST_SECONDS * SPEECH_RATE) {
    const heard = await copper.speech.write(
      encoded(
        sound.subarray(start, start + SPEECH_WINDOW_SECONDS * SPEECH_RATE),
      ),
      language,
    );
    if (own !== run) return [];
    const offset = start / SPEECH_RATE;
    for (const { from, to, text } of heard.parts)
      parts.push({ from: from + offset, to: to + offset, text });
    start += Math.max(1, Math.round(heard.next * SPEECH_RATE));
    show({ part: Math.min(1, start / sound.length) });
  }
  return parts;
}

/** Starts, or asks first when the model has to be downloaded. */
export async function writeAsText(
  client: QueryClient,
  {
    vaultId,
    recording,
    note,
    language,
  }: Pick<Transcribing, "vaultId" | "recording" | "note" | "language">,
  /** The user agreed to the download. */
  agreed = false,
) {
  if (now.phase !== "off" && now.phase !== "asking") {
    showNotice({ text: "Copper is writing another recording. Wait for it." });
    return;
  }
  const own = ++run;
  const stopped = () => own !== run;
  show({ ...OFF, phase: "preparing", vaultId, recording, note, language });
  try {
    await flushOpenDocuments(vaultId);
    const [contents] = await copper.files.read(vaultId, note);
    // The work takes long, so a locked note is refused before it.
    const lock = lockAround(note, await copper.files.locks(vaultId));
    if (stopped()) return;
    if (lock !== undefined) throw new Error(lockedMessage(note, lock));
    if (hasTranscript(contents, note, recording)) {
      show(OFF);
      showNotice({
        text: "The text is in the note already. Remove it to write it again.",
      });
      return;
    }
    if (!(await copper.speech.model()).ready) {
      if (stopped()) return;
      if (!agreed) {
        show({ phase: "asking" });
        return;
      }
      await download(own);
      if (stopped()) return;
    }
    show({ phase: "preparing", part: 0 });
    // It can have another name since the download began.
    const sound = await soundOf(vaultId, now.recording);
    if (stopped()) return;
    show({ phase: "writing", part: 0 });
    const parts = await listen(sound, language, own);
    if (stopped()) return;
    // The note can have another name by now.
    const { note: target, recording: file } = now;
    show(OFF);
    if (!parts.length) {
      showNotice({ text: "Copper heard no words in this recording." });
      return;
    }
    await place(client, vaultId, target, file, parts);
  } catch (cause) {
    if (stopped()) return;
    show(OFF);
    showNotice({
      text: `Couldn’t write the recording: ${messageOf(cause)}`,
    });
  }
}

async function download(own: number) {
  show({ phase: "downloading", part: 0 });
  const timer = setInterval(() => {
    void copper.speech.model().then(({ downloading }) => {
      if (own === run && now.phase === "downloading" && downloading)
        show({ part: downloading / SPEECH_MODEL_SIZE });
    });
  }, POLL_MS);
  try {
    await copper.speech.downloadModel();
  } finally {
    clearInterval(timer);
  }
}

async function place(
  client: QueryClient,
  vaultId: string,
  note: string,
  recording: string,
  parts: SpokenPart[],
) {
  const text = transcriptOf(note, recording, parts);
  try {
    await changeNote(client, vaultId, note, (contents) =>
      withTranscript(contents, note, recording, text),
    );
    showNotice({
      text: `The text of the recording is in ${fileStem(note)}.`,
      action: {
        label: "Open",
        run: () => requestApp("open-note", { path: note }),
      },
    });
  } catch (cause) {
    // The work took long, so it is not thrown away with the note.
    showNotice({
      text: `Couldn’t write in the note: ${messageOf(cause)}`,
      action: {
        label: "Copy the text",
        run: () => void navigator.clipboard.writeText(text),
      },
    });
  }
}

/** Ends the question, the download or the writing. Nothing is written. */
export function stopTranscribing() {
  const { phase } = now;
  run++;
  show(OFF);
  if (phase === "downloading")
    void copper.speech.cancelDownload().catch(() => undefined);
  if (phase === "writing") void copper.speech.stop().catch(() => undefined);
}

/** Follows the note and the recording, or a folder around them. */
export function moveTranscribing(vaultId: string, from: string, to: string) {
  if (now.phase === "off" || now.vaultId !== vaultId) return;
  const moved = (path: string) =>
    path === from || path.startsWith(`${from}/`)
      ? to + path.slice(from.length)
      : path;
  show({ note: moved(now.note), recording: moved(now.recording) });
}

/** Frees the space. The next recording asks for the download again. */
export async function removeSpeechModel() {
  try {
    if (!(await copper.speech.model()).ready) {
      showNotice({ text: "There is no speech model on this computer." });
      return;
    }
    if (now.phase !== "off") stopTranscribing();
    await copper.speech.removeModel();
    showNotice({ text: "The speech model is removed." });
  } catch (cause) {
    showNotice({ text: `Couldn’t remove the model: ${messageOf(cause)}` });
  }
}

/**
 * Reads one note aloud with the voices of this computer. Voices that need the
 * internet are never used, so the text stays here.
 */
import { useSyncExternalStore } from "react";
import {
  type Sentence,
  spokenSentences,
} from "@/features/read-aloud/sentences";

export const SPEEDS = [0.8, 1, 1.2, 1.5, 1.75, 2];
const KEY = "copper:read-aloud";
/** Voices can arrive a moment after they are first asked for. */
const VOICES_MS = 2_000;
/** A voice that has not started by then is not going to. */
const START_MS = 10_000;

export interface ReadAloud {
  phase: "off" | "starting" | "playing" | "paused" | "no-voice" | "failed";
  vaultId: string;
  path: string;
  sentences: Sentence[];
  index: number;
  voices: SpeechSynthesisVoice[];
  /** `voiceURI` of the voice that reads. */
  voice: string;
  speed: number;
}

function saved(): { voice: string; speed: number } {
  try {
    const { voice, speed } = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return {
      voice: typeof voice === "string" ? voice : "",
      speed: SPEEDS.includes(speed) ? speed : 1,
    };
  } catch {
    return { voice: "", speed: 1 };
  }
}
function save({ voice, speed }: Pick<ReadAloud, "voice" | "speed">) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ voice, speed }));
  } catch {
    // The choice then holds until Copper closes.
  }
}

const OFF: ReadAloud = {
  phase: "off",
  vaultId: "",
  path: "",
  sentences: [],
  index: 0,
  voices: [],
  voice: "",
  speed: 1,
};
let now = OFF;
const listeners = new Set<() => void>();
function show(next: Partial<ReadAloud>) {
  now = { ...now, ...next };
  for (const listener of listeners) listener();
}
export const readAloudNow = () => now;
export const useReadAloud = () =>
  useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, readAloudNow);

const synth = () =>
  typeof speechSynthesis === "undefined" ? undefined : speechSynthesis;

const localVoices = () =>
  (synth()?.getVoices() ?? []).filter(({ localService }) => localService);

function waitForVoices(): Promise<SpeechSynthesisVoice[]> {
  const engine = synth();
  const first = localVoices();
  if (!engine || first.length) return Promise.resolve(first);
  return new Promise((resolve) => {
    const done = () => {
      const found = localVoices();
      if (!found.length && performance.now() < end) return;
      engine.removeEventListener("voiceschanged", done);
      clearTimeout(timer);
      resolve(found);
    };
    const end = performance.now() + VOICES_MS;
    const timer = setTimeout(() => {
      engine.removeEventListener("voiceschanged", done);
      resolve(localVoices());
    }, VOICES_MS);
    engine.addEventListener("voiceschanged", done);
  });
}

function pickVoice(voices: readonly SpeechSynthesisVoice[], wanted: string) {
  const language = (navigator.language || "en").toLowerCase();
  const speaks = (tag: string) => (voice: SpeechSynthesisVoice) =>
    voice.lang.toLowerCase().replace("_", "-").startsWith(tag);
  return (
    voices.find(({ voiceURI }) => voiceURI === wanted) ??
    voices.find(
      (voice) => voice.default && speaks(language.slice(0, 2))(voice),
    ) ??
    voices.find(speaks(language)) ??
    voices.find(speaks(language.slice(0, 2))) ??
    voices.find((voice) => voice.default) ??
    voices[0]
  );
}

/** Changes with each sentence, so that late events of an old one do nothing. */
let turn = 0;
/** The engine can forget an utterance that nothing else holds. */
const held: { utterance?: SpeechSynthesisUtterance } = {};
let timer: ReturnType<typeof setTimeout> | undefined;

function hush() {
  turn++;
  clearTimeout(timer);
  held.utterance = undefined;
  synth()?.cancel();
}

function speak(index: number) {
  hush();
  const engine = synth();
  const sentence = now.sentences[index];
  if (!engine || !sentence) return stopReading();
  const own = turn;
  const current = () => own === turn;
  const utterance = new SpeechSynthesisUtterance(sentence.text);
  const voice = now.voices.find(({ voiceURI }) => voiceURI === now.voice);
  if (voice) {
    utterance.voice = voice;
    utterance.lang = voice.lang;
  }
  utterance.rate = now.speed;
  const fail = () => {
    if (!current()) return;
    hush();
    show({ phase: "failed" });
  };
  utterance.onstart = () => {
    if (current()) clearTimeout(timer);
  };
  utterance.onend = () => {
    if (!current()) return;
    if (now.index + 1 < now.sentences.length) speak(now.index + 1);
    else stopReading();
  };
  utterance.onerror = fail;
  timer = setTimeout(fail, START_MS);
  held.utterance = utterance;
  show({ index, phase: "playing" });
  engine.speak(utterance);
}

/** Reads from the sentence at `from`, which is a place in the Markdown. */
export async function startReading(
  { vaultId, path }: Pick<ReadAloud, "vaultId" | "path">,
  source: string,
  from = 0,
): Promise<boolean> {
  hush();
  const sentences = spokenSentences(source);
  if (!sentences.length) {
    show(OFF);
    return false;
  }
  const at = sentences.findIndex(({ to }) => to > from);
  show({
    ...OFF,
    ...saved(),
    phase: "starting",
    vaultId,
    path,
    sentences,
    index: Math.max(0, at),
  });
  const own = turn;
  const voices = await waitForVoices();
  // The user closed it or started another note meanwhile.
  if (own !== turn) return true;
  const voice = pickVoice(voices, now.voice);
  if (!voice) {
    show({ phase: "no-voice" });
    return true;
  }
  show({ voices, voice: voice.voiceURI });
  speak(now.index);
  return true;
}

export function stopReading() {
  if (now.phase === "off") return;
  hush();
  show(OFF);
}

/**
 * A pause ends the sentence, and going on says it again. The pause of the
 * engine itself does nothing with some voices.
 */
export function togglePause() {
  if (now.phase === "playing") {
    hush();
    show({ phase: "paused" });
  } else if (now.phase === "paused" || now.phase === "failed") speak(now.index);
}

export function stepSentence(step: -1 | 1) {
  const index = Math.min(
    now.sentences.length - 1,
    Math.max(0, now.index + step),
  );
  if (now.phase === "playing") speak(index);
  else show({ index });
}

/** A new speed or voice says the sentence again. */
export function setReader(next: Partial<Pick<ReadAloud, "voice" | "speed">>) {
  show(next);
  save(now);
  if (now.phase === "playing") speak(now.index);
}

/** Follows changes of the note. The sentence that is read stays the same. */
export function changeSpokenText(source: string) {
  const sentences = spokenSentences(source);
  if (!sentences.length) return stopReading();
  const { sentences: old, index } = now;
  const most = Math.min(old.length, sentences.length);
  // The same sentence can stand in many places, so only what is between the
  // unchanged start and the unchanged end counts as changed.
  let start = 0;
  while (start < most && old[start].text === sentences[start].text) start += 1;
  let rest = 0;
  while (
    rest < most - start &&
    old[old.length - 1 - rest].text ===
      sentences[sentences.length - 1 - rest].text
  )
    rest += 1;
  if (index < start) return show({ sentences });
  if (index >= old.length - rest)
    return show({ sentences, index: index + sentences.length - old.length });
  const changed = sentences.slice(start, sentences.length - rest);
  if (changed.length) {
    const same = changed.findIndex(({ text }) => text === old[index].text);
    const at = same < 0 ? Math.min(index - start, changed.length - 1) : same;
    return show({ sentences, index: start + at });
  }
  // It is deleted, so the sentence after it is next.
  show({ sentences, index: Math.min(start, sentences.length - 1) });
  if (now.phase !== "playing") return;
  if (rest) speak(start);
  else stopReading();
}

/** Asks the note in front to be read. */
const START = "copper:read-aloud";
export function requestReadAloud(): boolean {
  const detail = { taken: false };
  window.dispatchEvent(new CustomEvent(START, { detail }));
  return detail.taken;
}
export function listenForReadAloud(start: () => boolean) {
  const listen = (event: Event) => {
    const { detail } = event as CustomEvent<{ taken: boolean }>;
    if (!detail.taken) detail.taken = start();
  };
  window.addEventListener(START, listen);
  return () => window.removeEventListener(START, listen);
}

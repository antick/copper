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
  /** The place that has the sentence now, closest to where it was. */
  const placeOf = (text: string | undefined, after = -1) => {
    let place = -1;
    sentences.forEach((sentence, at) => {
      const closer =
        place < 0 || Math.abs(at - now.index) < Math.abs(place - now.index);
      if (at > after && sentence.text === text && closer) place = at;
    });
    return place;
  };
  const same = placeOf(now.sentences[now.index]?.text);
  if (same >= 0) return show({ sentences, index: same });
  // It was edited or deleted. The sentences around it tell which.
  const firstPlace = (old: typeof sentences, after?: number) =>
    old.map(({ text }) => placeOf(text, after)).find((at) => at >= 0);
  const before = firstPlace(now.sentences.slice(0, now.index).reverse()) ?? -1;
  const next =
    firstPlace(now.sentences.slice(now.index + 1), before) ?? sentences.length;
  const deleted = next === before + 1;
  show({ sentences, index: Math.min(before + 1, sentences.length - 1) });
  if (deleted && now.phase === "playing") {
    if (next < sentences.length) speak(next);
    else stopReading();
  }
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

/** The rules by which the speech model writes text with times. */
import {
  SPEECH_LANGUAGES,
  SPEECH_WINDOW_SECONDS,
  type SpokenText,
} from "../../../shared/speech";

export const END = 50_257;
export const START = 50_258;
export const FIRST_LANGUAGE = 50_259;
export const TRANSCRIBE = 50_359;
export const NO_SPEECH = 50_362;
export const FIRST_TIME = 50_364;
const NO_TIMES = 50_363;
const SPACE = 220;
const TIME_STEP = 0.02;
/** The first words come within a second, or the sound is about to be cut. */
const LATEST_START = FIRST_TIME + 1 / TIME_STEP;
/** Signs such as notes and brackets, which describe sounds and not words. */
const NEVER = [
  1, 2, 7, 8, 9, 10, 14, 25, 26, 27, 28, 29, 31, 58, 59, 60, 61, 62, 63, 90, 91,
  92, 93, 359, 503, 522, 542, 873, 893, 902, 918, 922, 931, 1350, 1853, 1982,
  2460, 2627, 3246, 3253, 3268, 3536, 3846, 3961, 4183, 4667, 6585, 6647, 7273,
  9061, 9383, 10428, 10929, 11938, 12033, 12331, 12562, 13793, 14157, 14635,
  15265, 15618, 16553, 16604, 18362, 18956, 20075, 21675, 22520, 26130, 26161,
  26435, 28279, 29464, 31650, 32302, 32470, 36865, 42863, 47425, 49870, 50254,
];

export const tokenOfLanguage = (language: string) => {
  const at = SPEECH_LANGUAGES.indexOf(language);
  return at < 0 ? undefined : FIRST_LANGUAGE + at;
};

export function detectLanguage(scores: ArrayLike<number>): string {
  let best = 0;
  SPEECH_LANGUAGES.forEach((_, at) => {
    if (scores[FIRST_LANGUAGE + at] > scores[FIRST_LANGUAGE + best]) best = at;
  });
  return SPEECH_LANGUAGES[best];
}

/** Natural logarithm of the sum of what some scores stand for. */
function logSum(scores: ArrayLike<number>, from: number, to: number): number {
  let highest = Number.NEGATIVE_INFINITY;
  for (let at = from; at < to; at++)
    if (scores[at] > highest) highest = scores[at];
  if (highest === Number.NEGATIVE_INFINITY) return highest;
  let sum = 0;
  for (let at = from; at < to; at++) sum += Math.exp(scores[at] - highest);
  return highest + Math.log(sum);
}

/** How sure the model is that a token comes next, as a logarithm. */
export const likelihood = (scores: ArrayLike<number>, token: number) =>
  scores[token] - logSum(scores, 0, scores.length);

/** The next token. Times come in pairs around each part, and never go back. */
export function nextToken(
  given: ArrayLike<number>,
  written: readonly number[],
): { token: number; sure: number } {
  const scores = Float32Array.from(given);
  const forbid = (from: number, to = from + 1) =>
    scores.fill(Number.NEGATIVE_INFINITY, from, to);
  for (const token of NEVER) forbid(token);
  forbid(START, FIRST_TIME);
  forbid(NO_TIMES);
  const isTime = (token: number | undefined) =>
    token !== undefined && token >= FIRST_TIME;
  if (!written.length) {
    forbid(SPACE);
    // The first token is the time when the words start.
    forbid(0, FIRST_TIME);
    forbid(LATEST_START + 1, scores.length);
  } else {
    const last = written[written.length - 1];
    if (isTime(last)) {
      const opened = written.length < 2 || isTime(written[written.length - 2]);
      if (opened) forbid(FIRST_TIME, scores.length);
      else forbid(0, END);
    }
    const lastTime = [...written].reverse().find(isTime) ?? FIRST_TIME;
    // A part that is open can not end when it starts.
    forbid(FIRST_TIME, isTime(last) ? lastTime : lastTime + 1);
  }
  const all = logSum(scores, 0, scores.length);
  let word = END;
  for (let at = 0; at < FIRST_TIME; at++)
    if (scores[at] > scores[word]) word = at;
  if (logSum(scores, FIRST_TIME, scores.length) > scores[word])
    forbid(0, FIRST_TIME);
  let token = END;
  for (let at = 0; at < scores.length; at++)
    if (scores[at] > scores[token]) token = at;
  return { token, sure: scores[token] - all };
}

/**
 * Whether the end of the text says the same again and again, which the model
 * does with noise. Returns how many tokens are too many.
 */
export function repeated(tokens: readonly number[]): number {
  const words = tokens.filter((token) => token < END);
  for (let size = 1; size <= 24; size++) {
    // People also say a word a few times. Noise goes on for much longer.
    const times = Math.max(4, Math.ceil(24 / size));
    if (words.length < size * times) continue;
    const tail = words.slice(-size * times);
    if (tail.every((token, at) => token === tail[at % size]))
      return size * (times - 1);
  }
  return 0;
}

/**
 * Takes the words of a loop out until they are there once. Returns whether
 * there was one. Times stand between the words and do not count.
 */
export function cutLoop(tokens: number[]): boolean {
  const extra = repeated(tokens);
  for (let left = extra; left > 0; ) if ((tokens.pop() ?? 0) < END) left--;
  return extra > 0;
}

/** Reads the bytes of words from the vocabulary of the model. */
export function wordReader(vocabulary: Record<string, number>) {
  // Bytes that are no plain letters are written as letters from 256 up.
  const bytes = new Map<string, number>();
  let extra = 0;
  for (let byte = 0; byte < 256; byte++) {
    const plain =
      (byte >= 33 && byte <= 126) ||
      (byte >= 161 && byte <= 172) ||
      byte >= 174;
    bytes.set(String.fromCharCode(plain ? byte : 256 + extra++), byte);
  }
  const words: string[] = [];
  for (const [word, token] of Object.entries(vocabulary)) words[token] = word;
  return (tokens: readonly number[]) =>
    new TextDecoder().decode(
      Uint8Array.from(
        tokens.flatMap((token) =>
          token < END
            ? [...(words[token] ?? "")].map((sign) => bytes.get(sign) ?? 32)
            : [],
        ),
      ),
    );
}

/** Splits the tokens at their times, and says where to go on listening. */
export function partsOf(
  tokens: readonly number[],
  read: (tokens: readonly number[]) => string,
  /** Seconds of sound that were heard. */
  heard: number,
  /** Why the text ends: the model was done, went in circles or had to stop. */
  why: "done" | "loop" | "limit" = "done",
): Pick<SpokenText, "parts" | "next"> {
  const seconds = (token: number) => (token - FIRST_TIME) * TIME_STEP;
  const parts: SpokenText["parts"] = [];
  let words: number[] = [];
  let from = 0;
  let closed = 0;
  const add = (to: number) => {
    // A cut letter at the end can not be read.
    const text = read(words).replaceAll("\uFFFD", "").trim();
    if (text) parts.push({ from, to: Math.min(heard, to), text });
    words = [];
  };
  for (const token of tokens) {
    if (token < END) words.push(token);
    else if (token >= FIRST_TIME) {
      const at = seconds(token);
      if (words.length) {
        add(at);
        closed = at;
      }
      from = at;
    }
  }
  // Nothing of this sound is heard again, so all words count.
  const last =
    why === "loop" || (why === "done" && heard < SPEECH_WINDOW_SECONDS - 0.01);
  if (words.length && (last || !closed)) add(heard);
  if (last) return { parts, next: heard };
  const end = tokens[tokens.length - 1];
  const before = tokens[tokens.length - 2];
  // Two times at the end open a part that the cut sound does not finish.
  const cut =
    why === "limit" ||
    words.length > 0 ||
    (end >= FIRST_TIME && before >= FIRST_TIME);
  return { parts, next: Math.max(1, cut && closed ? closed : heard) };
}

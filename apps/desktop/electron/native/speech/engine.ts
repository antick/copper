import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import * as ort from "onnxruntime-web";
import {
  SPEECH_MODEL,
  SPEECH_RATE,
  SPEECH_WINDOW_SECONDS,
  type SpokenText,
} from "../../../shared/speech";
import {
  detectLanguage,
  END,
  likelihood,
  NO_SPEECH,
  nextToken,
  partsOf,
  repeated,
  START,
  TRANSCRIBE,
  tokenOfLanguage,
  wordReader,
} from "./decode";
import { MEL_BANDS, MEL_FRAMES, melOf } from "./mel";

const LAYERS = 6;
const HEADS = 8;
const HEAD_SIZE = 64;
/** Longer than anybody says in half a minute. */
const MOST_TOKENS = 220;
/** Below this there is only the hum of the room. */
const SILENCE = 0.0015;

const hashOf = (bytes: Buffer) =>
  crypto.createHash("sha256").update(bytes).digest("hex");

/** Loads the model after it has checked each file again. */
export async function loadSpeechEngine(
  folder: string,
  runtime: { mjs: string; wasm: string },
  threads: number,
  files: readonly { name: string; sha256: string }[] = SPEECH_MODEL.files,
) {
  const [encoderFile, decoderFile, words] = files.map(({ name, sha256 }) => {
    const bytes = fs.readFileSync(path.join(folder, name));
    if (hashOf(bytes) !== sha256) throw new Error("damaged");
    return bytes;
  });
  ort.env.wasm.wasmPaths = runtime;
  ort.env.wasm.numThreads = threads;
  ort.env.logLevel = "error";
  const options = { executionProviders: ["wasm"] };
  const encoder = await ort.InferenceSession.create(encoderFile, options);
  const decoder = await ort.InferenceSession.create(decoderFile, options);
  const read = wordReader(JSON.parse(words.toString("utf8")));

  type Memory = Record<string, ort.Tensor>;
  const empty = (): Memory =>
    Object.fromEntries(
      Array.from({ length: LAYERS }, (_, layer) =>
        ["decoder.key", "decoder.value", "encoder.key", "encoder.value"].map(
          (name) => [
            `past_key_values.${layer}.${name}`,
            new ort.Tensor("float32", new Float32Array(), [
              1,
              HEADS,
              0,
              HEAD_SIZE,
            ]),
          ],
        ),
      ).flat(),
    );

  /** Scores for what comes after each token, and what to remember of them. */
  async function step(heard: ort.Tensor, tokens: number[], memory?: Memory) {
    const results = await decoder.run({
      input_ids: new ort.Tensor(
        "int64",
        BigInt64Array.from(tokens, (token) => BigInt(token)),
        [1, tokens.length],
      ),
      encoder_hidden_states: heard,
      use_cache_branch: new ort.Tensor("bool", [Boolean(memory)], [1]),
      ...(memory ?? empty()),
    });
    const next: Memory = {};
    for (const [name, value] of Object.entries(results)) {
      if (!name.startsWith("present.")) continue;
      const past = name.replace("present", "past_key_values");
      // What it knows of the sound is only there after the first step.
      next[past] = memory && past.includes(".encoder.") ? memory[past] : value;
    }
    const scores = results.logits.data as Float32Array;
    const size = scores.length / tokens.length;
    return {
      memory: next,
      scores: (at: number) => scores.subarray(at * size, (at + 1) * size),
    };
  }

  /** Writes what is said in up to 30 seconds of sound. */
  async function listen(
    sound: Float32Array,
    language?: string,
  ): Promise<SpokenText> {
    const heard = Math.min(sound.length / SPEECH_RATE, SPEECH_WINDOW_SECONDS);
    const nothing = { parts: [], next: heard, language: language ?? "" };
    let power = 0;
    for (const value of sound) power += value * value;
    if (Math.sqrt(power / Math.max(1, sound.length)) < SILENCE) return nothing;
    const { last_hidden_state: state } = await encoder.run({
      input_features: new ort.Tensor("float32", melOf(sound), [
        1,
        MEL_BANDS,
        MEL_FRAMES,
      ]),
    });
    let spoken = language && tokenOfLanguage(language) ? language : undefined;
    const first = await step(state, [START]);
    const silent = Math.exp(likelihood(first.scores(0), NO_SPEECH));
    spoken ??= detectLanguage(first.scores(0));
    const prompt = [START, tokenOfLanguage(spoken) ?? START + 1, TRANSCRIBE];
    let { memory, scores } = await step(state, prompt);
    let row = scores(prompt.length - 1);
    const tokens: number[] = [];
    let sure = 0;
    let looped = false;
    while (tokens.length < MOST_TOKENS) {
      const next = nextToken(row, tokens);
      sure += next.sure;
      if (next.token === END) break;
      tokens.push(next.token);
      const extra = repeated(tokens);
      if (extra) {
        tokens.splice(tokens.length - extra);
        looped = true;
        break;
      }
      ({ memory, scores } = await step(state, [next.token], memory));
      row = scores(0);
    }
    // It would guess words for a noise.
    if (silent > 0.6 && sure / (tokens.length + 1) < -1)
      return { ...nothing, language: spoken };
    // After a loop it goes on behind this sound.
    const found = partsOf(tokens, read, heard, looped || undefined);
    return { ...found, language: spoken };
  }
  return { listen };
}

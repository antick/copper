/**
 * Runs the real model. It is large, so this needs a folder with its files:
 * COPPER_SPEECH_MODEL=<folder> COPPER_SPEECH_SOUND=<16 kHz mono wav>
 */
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { expect, it } from "vitest";
import { loadSpeechEngine } from "./engine";

const { COPPER_SPEECH_MODEL: folder, COPPER_SPEECH_SOUND: sound } = process.env;

it.skipIf(!folder || !sound)(
  "writes what is said in a recording",
  async () => {
    const runtime = path.dirname(
      createRequire(import.meta.url).resolve("onnxruntime-web"),
    );
    const address = (name: string) =>
      pathToFileURL(path.join(runtime, name)).href;
    const engine = await loadSpeechEngine(
      String(folder),
      {
        mjs: address("ort-wasm-simd-threaded.mjs"),
        wasm: address("ort-wasm-simd-threaded.wasm"),
      },
      4,
    );
    const bytes = fs.readFileSync(String(sound));
    const start = bytes.indexOf("data") + 8;
    const samples = new Int16Array(
      bytes.buffer.slice(
        bytes.byteOffset + start,
        bytes.byteOffset + bytes.length - ((bytes.length - start) % 2),
      ),
    );
    const began = performance.now();
    const text = await engine.listen(
      Float32Array.from(
        samples.subarray(0, 480_000),
        (value) => value / 32_768,
      ),
    );
    console.log(
      JSON.stringify(text),
      Math.round(performance.now() - began),
      "ms",
    );
    expect(text.parts.length).toBeGreaterThan(0);
    expect(text.parts.every(({ from, to }) => from <= to)).toBe(true);
  },
  120_000,
);

/** Runs the speech model in a process of its own, so Copper stays quick. */
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { loadSpeechEngine } from "./engine";
import type { SpeechAsk, SpeechReply } from "./service";

/** The built app has the files of the runtime beside this one. */
function runtimeFiles() {
  const built = path.join(import.meta.dirname, "speech");
  const folder = fs.existsSync(built)
    ? // They are outside the archive, because threads start from the file.
      built.replace(/app\.asar(?=[\\/])/, "app.asar.unpacked")
    : path.dirname(createRequire(import.meta.url).resolve("onnxruntime-web"));
  const address = (name: string) => pathToFileURL(path.join(folder, name)).href;
  return {
    mjs: address("ort-wasm-simd-threaded.mjs"),
    wasm: address("ort-wasm-simd-threaded.wasm"),
  };
}

interface Port {
  postMessage(reply: SpeechReply): void;
  on(event: "message", run: (event: { data: SpeechAsk }) => void): void;
}
const port = (process as unknown as { parentPort: Port }).parentPort;
let engine: ReturnType<typeof loadSpeechEngine> | undefined;

port.on("message", ({ data: { id, folder, sound, language } }) => {
  // Some cores stay free for everything else.
  engine ??= loadSpeechEngine(
    folder,
    runtimeFiles(),
    Math.max(1, Math.min(4, Math.floor(os.availableParallelism() / 2))),
  );
  const pieces = Float32Array.from(sound, (value) => value / 32_768);
  engine
    .then((ready) => ready.listen(pieces, language))
    .then(
      (text) => port.postMessage({ id, text }),
      (error: unknown) => {
        port.postMessage({
          id,
          error: error instanceof Error ? error.message : String(error),
        });
      },
    );
});

import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

/**
 * Puts the runtime of the speech model beside the main process. It loads these
 * two by their address, so they can't be part of a bundle.
 */
export function speechRuntime() {
  const folder = path.dirname(
    createRequire(import.meta.url).resolve("onnxruntime-web"),
  );
  return {
    name: "copper-speech-runtime",
    apply: "build" as const,
    generateBundle(this: {
      emitFile: (file: {
        type: "asset";
        fileName: string;
        source: Uint8Array;
      }) => void;
    }) {
      for (const name of [
        "ort-wasm-simd-threaded.mjs",
        "ort-wasm-simd-threaded.wasm",
      ])
        this.emitFile({
          type: "asset",
          fileName: `speech/${name}`,
          source: readFileSync(path.join(folder, name)),
        });
    },
  };
}

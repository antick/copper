import path from "node:path";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, externalizeDepsPlugin } from "electron-vite";
import { excalidrawAssets } from "./scripts/excalidraw-assets";
import { rendererCsp } from "./scripts/renderer-csp";
import { speechRuntime } from "./scripts/speech-runtime";

const dirname = path.dirname(fileURLToPath(import.meta.url));
// Only the signed release helper opts into updates. Ordinary builds stay local.
const releaseDefines = {
  __COPPER_UPDATES_ENABLED__: JSON.stringify(
    process.env.COPPER_RELEASE_UPDATES === "1" && process.platform === "darwin",
  ),
};

export default defineConfig({
  main: {
    define: releaseDefines,
    // rrule has no form that Node loads by name, so it is bundled.
    plugins: [externalizeDepsPlugin({ exclude: ["rrule"] }), speechRuntime()],
    build: {
      rollupOptions: {
        input: {
          index: path.resolve(dirname, "electron/main/index.ts"),
          // Runs in a process of its own.
          "speech-worker": path.resolve(
            dirname,
            "electron/native/speech/speech-worker.ts",
          ),
          // Runs in a worker thread of its own.
          "pdf-text-worker": path.resolve(
            dirname,
            "electron/native/index/pdf-text-worker.ts",
          ),
        },
      },
    },
  },
  preload: {
    define: releaseDefines,
    build: {
      externalizeDeps: false,
      rollupOptions: {
        input: {
          index: path.resolve(dirname, "electron/preload/index.ts"),
        },
        output: {
          format: "cjs",
          entryFileNames: "index.cjs",
          inlineDynamicImports: true,
        },
        external: ["electron"],
      },
    },
  },
  renderer: {
    define: releaseDefines,
    root: ".",
    plugins: [
      rendererCsp(),
      excalidrawAssets(),
      tanstackRouter({
        target: "react",
        autoCodeSplitting: false,
      }),
      react(),
      tailwindcss(),
    ],
    resolve: {
      alias: {
        "@": path.resolve(dirname, "./src"),
      },
    },
    build: {
      rollupOptions: {
        input: {
          index: path.resolve(dirname, "index.html"),
          mini: path.resolve(dirname, "mini.html"),
        },
      },
    },
    server: {
      port: 1420,
      strictPort: true,
    },
  },
});

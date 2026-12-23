import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const FONTS = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../node_modules/@excalidraw/excalidraw/dist/prod/fonts",
);
export const EXCALIDRAW_ASSET_DIR = "excalidraw-assets";

function fontFiles(directory = FONTS, found: string[] = []): string[] {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) fontFiles(absolute, found);
    else if (entry.name.endsWith(".woff2")) found.push(absolute);
  }
  return found;
}

/**
 * Serves Excalidraw's fonts in development and copies them into the build,
 * so sketches never fall back to Excalidraw's CDN (the CSP blocks it).
 */
export function excalidrawAssets() {
  const prefix = `/${EXCALIDRAW_ASSET_DIR}/fonts/`;
  let building = false;
  return {
    name: "copper-excalidraw-assets",
    configResolved(config: { command: string }) {
      building = config.command === "build";
    },
    configureServer(server: {
      middlewares: {
        use: (
          handler: (
            request: { url?: string },
            response: {
              setHeader: (name: string, value: string) => void;
              end: (body: Buffer) => void;
            },
            next: () => void,
          ) => void,
        ) => void;
      };
    }) {
      server.middlewares.use((request, response, next) => {
        const url = request.url?.split("?")[0] ?? "";
        const index = url.indexOf(prefix);
        if (index < 0) return next();
        const relative = decodeURIComponent(url.slice(index + prefix.length));
        const file = path.resolve(FONTS, relative);
        if (!file.startsWith(`${FONTS}${path.sep}`) || !fs.existsSync(file)) {
          return next();
        }
        response.setHeader("Content-Type", "font/woff2");
        response.end(fs.readFileSync(file));
      });
    },
    /**
     * Excalidraw appends its CDN as a last font source. The CSP blocks it,
     * but Chromium still logs a violation for every font, so the build points
     * the fallback at the bundled fonts too. Fails the build if Excalidraw's
     * code changes, so an upgrade cannot quietly bring the CDN back.
     */
    transform(code: string, id: string) {
      if (
        !building ||
        !id.includes("@excalidraw/excalidraw") ||
        !code.includes("esm.sh")
      ) {
        return null;
      }
      const fallback =
        /"ASSETS_FALLBACK_URL",`https:\/\/esm\.sh\/\$\{(?:[^`]|`[^`]*`)*?\}\/dist\/prod\/`/;
      if (!fallback.test(code)) {
        throw new Error(
          "Excalidraw's font fallback changed; update scripts/excalidraw-assets.ts.",
        );
      }
      return {
        code: code.replace(
          fallback,
          `"ASSETS_FALLBACK_URL",new URL("${EXCALIDRAW_ASSET_DIR}/",document.baseURI).href`,
        ),
        map: null,
      };
    },
    generateBundle(this: {
      emitFile: (file: {
        type: "asset";
        fileName: string;
        source: Uint8Array;
      }) => void;
    }) {
      for (const file of fontFiles()) {
        const relative = path.relative(FONTS, file).split(path.sep).join("/");
        this.emitFile({
          type: "asset",
          fileName: `${EXCALIDRAW_ASSET_DIR}/fonts/${relative}`,
          source: fs.readFileSync(file),
        });
      }
    },
  };
}

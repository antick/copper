import { lazy, Suspense } from "react";

declare global {
  interface Window {
    EXCALIDRAW_ASSET_PATH?: string | string[];
  }
}

// Excalidraw is large, so it loads with the first sketch. Its fonts are
// bundled with Copper (see scripts/excalidraw-assets.ts); the path must be
// set before the library loads so it never uses its CDN fallback.
const SketchView = lazy(() => {
  window.EXCALIDRAW_ASSET_PATH = new URL(
    "excalidraw-assets/",
    document.baseURI,
  ).href;
  return import("@/features/sketch/sketch-view").then((module) => ({
    default: module.SketchView,
  }));
});

export function SketchPane(props: { vaultId: string; path: string }) {
  return (
    <Suspense
      fallback={
        <div className="copper-image-state" role="status">
          Opening sketch…
        </div>
      }
    >
      <SketchView {...props} />
    </Suspense>
  );
}

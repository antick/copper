import { exportToSvg } from "@excalidraw/excalidraw";
import { useEffect, useRef, useState } from "react";
import { useDocumentTheme } from "@/features/boards/use-document-theme";
import { parseSketch } from "@/features/sketch/sketch-file";
import { sketchJson } from "@/features/sketch/sketch-note";
import { messageOf } from "@/lib/message-of";

/** A sketch as a still picture. */
export default function SketchPicture({
  path,
  contents,
}: {
  path: string;
  contents: string;
}) {
  const theme = useDocumentTheme();
  const host = useRef<HTMLDivElement>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    void (async () => {
      const scene = parseSketch(sketchJson(path, contents));
      const svg = await exportToSvg({
        elements: scene.elements,
        appState: {
          ...scene.appState,
          exportBackground: false,
          exportWithDarkMode: theme === "dark",
        },
        files: scene.files,
      } as Parameters<typeof exportToSvg>[0]);
      if (!live) return;
      svg.removeAttribute("width");
      svg.removeAttribute("height");
      host.current?.replaceChildren(svg);
      setError("");
    })().catch((cause: unknown) => {
      if (live) setError(messageOf(cause));
    });
    return () => {
      live = false;
    };
  }, [path, contents, theme]);
  return (
    <>
      <div
        ref={host}
        className="copper-embed-drawing"
        role="img"
        aria-label="Sketch"
      />
      {error ? <p className="note-embed-message">{error}</p> : null}
    </>
  );
}

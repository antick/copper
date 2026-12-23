import { Excalidraw, MainMenu, serializeAsJSON } from "@excalidraw/excalidraw";
import "@excalidraw/excalidraw/index.css";
import { useEffect, useMemo, useRef } from "react";
import { useDocumentTheme } from "@/features/boards/use-document-theme";
import { useDrawingFile } from "@/features/boards/use-drawing-file";
import {
  parseSketch,
  SketchParseError,
  type SketchScene,
} from "@/features/sketch/sketch-file";

import "./sketch.css";

/** Serializing large scenes is costly; wait for a pause in changes. */
const SERIALIZE_DELAY_MS = 250;

type ExcalidrawProps = Parameters<typeof Excalidraw>[0];
type InitialData = NonNullable<ExcalidrawProps["initialData"]>;
type OnChange = NonNullable<ExcalidrawProps["onChange"]>;

export function SketchView({
  vaultId,
  path,
}: {
  vaultId: string;
  path: string;
}) {
  const file = useDrawingFile(vaultId, path);
  const parsed = useMemo(() => {
    if (file.contents === undefined) return null;
    try {
      return { scene: parseSketch(file.contents) };
    } catch (cause) {
      return {
        error:
          cause instanceof SketchParseError
            ? cause.message
            : "The sketch could not be read.",
      };
    }
  }, [file.contents]);

  if (file.loading) {
    return (
      <div className="copper-image-state" role="status">
        Opening sketch…
      </div>
    );
  }
  if (file.loadError || !parsed || "error" in parsed) {
    return (
      <div className="copper-image-state" role="alert">
        <strong>Couldn’t open {path.split("/").at(-1)}</strong>
        <span>
          {parsed && "error" in parsed
            ? parsed.error
            : file.loadError instanceof Error
              ? file.loadError.message
              : "The sketch could not be read."}
        </span>
        <span>The file was not changed.</span>
      </div>
    );
  }
  return (
    <div className="copper-sketch">
      <SketchCanvas
        key={file.generation}
        scene={parsed.scene}
        initialText={file.contents ?? ""}
        readOnly={file.state === "conflict"}
        onChange={file.change}
      />
      {file.state === "conflict" ? (
        <div
          className="copper-board-conflict copper-sketch-conflict"
          role="alert"
        >
          <span>This sketch changed on disk. Editing is paused.</span>
          <button
            type="button"
            className="copper-text-button"
            onClick={() => void file.reload()}
          >
            Reload from disk
          </button>
          <button
            type="button"
            className="copper-text-button"
            onClick={() => void file.keepMine()}
          >
            Keep my sketch
          </button>
        </div>
      ) : null}
      {file.state === "error" && file.error ? (
        <div className="copper-sketch-status" role="status">
          Couldn’t save: {file.error}
        </div>
      ) : null}
    </div>
  );
}

function SketchCanvas({
  scene,
  initialText,
  readOnly,
  onChange,
}: {
  scene: SketchScene;
  initialText: string;
  readOnly: boolean;
  onChange: (contents: string) => void;
}) {
  const theme = useDocumentTheme();
  const last = useRef(initialText);
  const latest = useRef<Parameters<OnChange> | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const initialData = useMemo(
    () =>
      ({
        elements: scene.elements,
        appState: scene.appState,
        files: scene.files,
        scrollToContent: true,
      }) as InitialData,
    [scene],
  );

  const serialize = () => {
    const args = latest.current;
    if (!args) return;
    const [elements, appState, files] = args;
    const text = `${serializeAsJSON(elements, appState, files, "local")}\n`;
    // Selection and scrolling change app state but not the saved file.
    if (text === last.current) return;
    last.current = text;
    onChange(text);
  };
  const serializeRef = useRef(serialize);
  serializeRef.current = serialize;

  useEffect(
    () => () => {
      // Closing the sketch keeps the last change.
      window.clearTimeout(timer.current);
      serializeRef.current();
    },
    [],
  );

  return (
    <Excalidraw
      initialData={initialData}
      theme={theme}
      viewModeEnabled={readOnly}
      langCode="en"
      UIOptions={{
        canvasActions: {
          loadScene: false,
          saveToActiveFile: false,
          export: false,
          toggleTheme: false,
          saveAsImage: true,
          clearCanvas: true,
          changeViewBackgroundColor: true,
        },
      }}
      onChange={(...args) => {
        latest.current = args;
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(
          () => serializeRef.current(),
          SERIALIZE_DELAY_MS,
        );
      }}
    >
      <MainMenu>
        <MainMenu.DefaultItems.SaveAsImage />
        <MainMenu.DefaultItems.ChangeCanvasBackground />
        <MainMenu.DefaultItems.ClearCanvas />
        <MainMenu.Separator />
        <MainMenu.DefaultItems.Help />
      </MainMenu>
    </Excalidraw>
  );
}

import { Excalidraw, MainMenu, serializeAsJSON } from "@excalidraw/excalidraw";
import { LockBar } from "@/features/locks/lock-bar";
import { useLock } from "@/features/locks/locks";
import "@excalidraw/excalidraw/index.css";
import { useEffect, useMemo, useRef } from "react";
import { useDocumentTheme } from "@/features/boards/use-document-theme";
import { useDrawingFile } from "@/features/boards/use-drawing-file";
import { UnavailableDocumentDraft } from "@/features/editor/unavailable-document-draft";
import {
  parseSketch,
  SketchParseError,
  type SketchScene,
} from "@/features/sketch/sketch-file";

import { sketchJson, withSketchJson } from "@/features/sketch/sketch-note";
import { useSketchLibrary } from "@/features/sketch/use-sketch-library";

import "./sketch.css";

/** Serializing large scenes is costly; wait for a pause in changes. */
const SERIALIZE_DELAY_MS = 250;

type ExcalidrawProps = Parameters<typeof Excalidraw>[0];
type InitialData = NonNullable<ExcalidrawProps["initialData"]>;
type OnChange = NonNullable<ExcalidrawProps["onChange"]>;
type OnLinkOpen = NonNullable<ExcalidrawProps["onLinkOpen"]>;

/** Opens web links in the browser. Excalidraw's own new window is blocked. */
const openLink: OnLinkOpen = (element, event) => {
  event.preventDefault();
  // The preload script already opened a link that is a real anchor.
  if (event.detail.nativeEvent.defaultPrevented || !element.link) return;
  void window.copperDesktop?.openExternal?.(element.link);
};

export function SketchView({
  vaultId,
  path,
}: {
  vaultId: string;
  path: string;
}) {
  const file = useDrawingFile(vaultId, path);
  const locked = useLock(vaultId, path) !== undefined;
  const lastLoaded = useRef<string>(undefined);
  const parsed = useMemo(() => {
    if (file.contents === undefined) return null;
    try {
      return { scene: parseSketch(sketchJson(path, file.contents)) };
    } catch (cause) {
      return {
        error:
          cause instanceof SketchParseError
            ? cause.message
            : "The sketch could not be read.",
      };
    }
  }, [file.contents, path]);
  /** What the file says now, so that the text around a drawing stays. */
  const written = useRef("");
  if (file.contents !== undefined && lastLoaded.current !== file.contents) {
    lastLoaded.current = file.contents;
    written.current = file.contents;
  }

  if (file.loading) {
    return (
      <div className="copper-image-state" role="status">
        Opening sketch…
      </div>
    );
  }
  if (file.orphan !== undefined) {
    return (
      <UnavailableDocumentDraft
        contents={file.orphan}
        message={
          file.loadError instanceof Error ? file.loadError.message : undefined
        }
        onDiscard={file.discardOrphan}
      />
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
      <LockBar vaultId={vaultId} path={path} what="sketch" />
      <SketchCanvas
        key={file.generation}
        scene={parsed.scene}
        readOnly={locked || file.state === "conflict"}
        onChange={(json) => {
          if (locked) return;
          written.current = withSketchJson(path, written.current, json);
          file.change(written.current);
        }}
        onHold={file.hold}
        onRelease={file.release}
      />
      {file.state === "conflict" ? (
        <div
          className="copper-board-conflict copper-sketch-conflict"
          role="alert"
        >
          <span>
            This sketch changed on disk. Editing is paused.
            {file.error ? ` That didn’t work: ${file.error}` : ""}
          </span>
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
      {file.error && file.state !== "conflict" ? (
        <div className="copper-sketch-status" role="status">
          Couldn’t save: {file.error}
        </div>
      ) : null}
    </div>
  );
}

function sketchText([elements, appState, files]: Parameters<OnChange>) {
  return `${serializeAsJSON(elements, appState, files, "local")}\n`;
}

function SketchCanvas({
  scene,
  readOnly,
  onChange,
  onHold,
  onRelease,
}: {
  scene: SketchScene;
  readOnly: boolean;
  onChange: (contents: string) => void;
  /** An edit is waiting to be serialized. */
  onHold: () => void;
  /** The waiting change turned out not to touch the file. */
  onRelease: () => void;
}) {
  const theme = useDocumentTheme();
  const library = useSketchLibrary();
  // Excalidraw writes a file its own way, so changes are measured against
  // what it writes for the loaded scene. Opening a sketch then saves nothing.
  const last = useRef<string | null>(null);
  const latest = useRef<Parameters<OnChange> | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const initialData = useMemo(
    () =>
      ({
        elements: scene.elements,
        appState: scene.appState,
        files: scene.files,
        libraryItems: library.libraryItems,
        scrollToContent: true,
      }) as InitialData,
    [scene, library.libraryItems],
  );

  const serialize = () => {
    const args = latest.current;
    if (!args) return;
    latest.current = null;
    const text = sketchText(args);
    // Selection and scrolling change app state but not the saved file.
    if (text === last.current) return onRelease();
    last.current = text;
    onChange(text);
  };
  const serializeRef = useRef(serialize);
  serializeRef.current = serialize;

  useEffect(() => {
    const handOver = () => {
      window.clearTimeout(timer.current);
      serializeRef.current();
    };
    // Child effects run first, so the file hook then saves this change too.
    window.addEventListener("copper:flush-documents", handOver);
    return () => {
      window.removeEventListener("copper:flush-documents", handOver);
      // Closing the sketch keeps the last change.
      handOver();
    };
  }, []);

  return (
    <>
      <Excalidraw
        initialData={initialData}
        theme={theme}
        viewModeEnabled={readOnly}
        onLinkOpen={openLink}
        excalidrawAPI={library.excalidrawAPI}
        onLibraryChange={library.onLibraryChange}
        // An embed is a web page in a frame, and Copper blocks those.
        validateEmbeddable={false}
        // Its library link is hidden. Without this it would hold the path of
        // this app's own page, which can contain the user's name.
        libraryReturnUrl="https://excalidraw.com/"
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
          if (last.current === null) {
            last.current = sketchText(args);
            return;
          }
          latest.current = args;
          onHold();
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
      {library.error ? (
        <div
          className="copper-sketch-status copper-sketch-library-status"
          role="status"
        >
          {library.error}
        </div>
      ) : null}
    </>
  );
}

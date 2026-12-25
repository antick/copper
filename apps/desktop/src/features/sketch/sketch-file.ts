/** The parts of an `.excalidraw` file the sketch view needs. */
export interface SketchScene {
  elements: unknown[];
  appState: Record<string, unknown>;
  files: Record<string, unknown>;
}

export class SketchParseError extends Error {
  override name = "SketchParseError";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Reads an Excalidraw JSON file, or throws SketchParseError with a reason. */
export function parseSketch(text: string): SketchScene {
  if (!text.trim()) return { elements: [], appState: {}, files: {} };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (cause) {
    throw new SketchParseError(
      `The sketch is not valid JSON: ${cause instanceof Error ? cause.message : String(cause)}`,
    );
  }
  if (!isRecord(raw) || raw.type !== "excalidraw") {
    throw new SketchParseError("This file is not an Excalidraw sketch.");
  }
  if (raw.elements !== undefined && !Array.isArray(raw.elements)) {
    throw new SketchParseError("The sketch's elements must be a list.");
  }
  return {
    elements: (raw.elements as unknown[] | undefined) ?? [],
    appState: isRecord(raw.appState) ? raw.appState : {},
    files: isRecord(raw.files) ? raw.files : {},
  };
}

/** Sketches kept inside a note, in an `.excalidraw.md` file. */
import LZString from "lz-string";
import { SketchParseError } from "@/features/sketch/sketch-file";
import { isSketchNote } from "../../../shared/file-kinds";

/** Where the code of a drawing starts. A note can hold other code too. */
const DRAWING = /^(#{1,2} Drawing\n+)?```(compressed-json|json)\n/gm;
const TEXTS = /^## Text Elements\n/m;
const NEXT_PART = /\n(?:%%|#{1,2} )/g;
/** Packed drawings are broken into lines of this length. */
const LINE = 256;

/**
 * Finds the code of the drawing. It comes after the written texts, which can
 * look like a drawing themselves, so the last one counts.
 */
function findDrawing(contents: string) {
  const starts = [...contents.matchAll(DRAWING)];
  const start = starts.filter(([, heading]) => heading).at(-1) ?? starts.at(-1);
  if (!start) return undefined;
  const from = start.index + start[0].length;
  const to = contents.indexOf("\n```", from - 1);
  return to < 0
    ? undefined
    : { start: start.index, from, to, packed: start[2] !== "json" };
}

function readDrawing(contents: string): string {
  const drawing = findDrawing(contents);
  if (!drawing) throw new SketchParseError("This note holds no drawing.");
  const body = contents.slice(drawing.from, Math.max(drawing.from, drawing.to));
  if (!drawing.packed) return body;
  const json = LZString.decompressFromBase64(body.replace(/\s/g, ""));
  if (!json) throw new SketchParseError("The drawing in this note is damaged.");
  return json;
}

/** The scene inside a file, as plain sketch JSON. */
export function sketchJson(path: string, contents: string): string {
  if (!isSketchNote(path)) return contents;
  return contents.trim() ? readDrawing(contents) : "";
}

/** Puts a changed scene back, and keeps the rest of the note. */
export function withSketchJson(
  path: string,
  contents: string,
  json: string,
): string {
  if (!isSketchNote(path)) return json;
  const source = contents.trim() ? contents : emptySketchNote();
  const drawing = findDrawing(source);
  if (!drawing) return source;
  const before = source.slice(0, drawing.start);
  const texts = findTexts(before, source);
  const body = drawing.packed
    ? (
        LZString.compressToBase64(JSON.stringify(JSON.parse(json))).match(
          new RegExp(`.{1,${LINE}}`, "g"),
        ) ?? []
      ).join("\n\n")
    : json.trimEnd();
  return [
    texts
      ? before.slice(0, texts.from) + textLines(json) + before.slice(texts.to)
      : before,
    source.slice(drawing.start, drawing.from),
    body,
    source.slice(drawing.to),
  ].join("");
}

/** The texts of the drawing that a note holds now. */
function writtenTexts(source: string) {
  try {
    return textElements(readDrawing(source));
  } catch {
    // A new packed drawing is still empty.
    return [];
  }
}

/** The list of written texts, in the part of a note before its drawing. */
function findTexts(before: string, source: string) {
  const heading = TEXTS.exec(before);
  if (!heading) return undefined;
  const from = heading.index + heading[0].length;
  // A text can hold a line that looks like the next part of the note, so the
  // list goes on at least to the last id of a text.
  let last = from;
  for (const { id } of writtenTexts(source)) {
    const mark = ` ^${id}`;
    const at = before.lastIndexOf(mark);
    if (at >= from) last = Math.max(last, at + mark.length);
  }
  // An empty list is followed by the next part at once.
  NEXT_PART.lastIndex = last === from ? from - 1 : last;
  const next = NEXT_PART.exec(before)?.index ?? before.length;
  return { from, to: Math.max(from, next) };
}

function textElements(json: string) {
  const { elements = [] } = JSON.parse(json) as {
    elements?: {
      type?: string;
      id?: string;
      text?: string;
      originalText?: string;
      isDeleted?: boolean;
    }[];
  };
  return elements.filter(
    ({ type, isDeleted }) => type === "text" && !isDeleted,
  );
}

/** Written text of a drawing, so that search and links find it. */
const textLines = (json: string) =>
  textElements(json)
    .map(
      ({ id, text, originalText }) => `${originalText ?? text ?? ""} ^${id}\n`,
    )
    .join("\n");

export const emptySketchNote = () =>
  [
    "---",
    "excalidraw-plugin: parsed",
    "tags: [excalidraw]",
    "---",
    "",
    "# Excalidraw Data",
    "",
    "## Text Elements",
    "",
    "%%",
    "## Drawing",
    "```json",
    '{"type":"excalidraw","version":2,"source":"copper","elements":[],"appState":{},"files":{}}',
    "```",
    "%%",
    "",
  ].join("\n");

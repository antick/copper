/** Sketches kept inside a note, in an `.excalidraw.md` file. */
import LZString from "lz-string";
import { SketchParseError } from "@/features/sketch/sketch-file";
import { isSketchNote } from "../../../shared/file-kinds";

const DRAWING = /(^|\n)(```(compressed-json|json)\n)([\s\S]*?)(\n```)/;
const TEXTS = /(^|\n)(## Text Elements\n)([\s\S]*?)(?=\n(?:%%|#{1,2} )|$)/;
/** Packed drawings are broken into lines of this length. */
const LINE = 256;

/** The scene inside a file, as plain sketch JSON. */
export function sketchJson(path: string, contents: string): string {
  if (!isSketchNote(path)) return contents;
  if (!contents.trim()) return "";
  const [, , , form, body] = DRAWING.exec(contents) ?? [];
  if (body === undefined)
    throw new SketchParseError("This note holds no drawing.");
  if (form === "json") return body;
  const json = LZString.decompressFromBase64(body.replace(/\s/g, ""));
  if (!json) throw new SketchParseError("The drawing in this note is damaged.");
  return json;
}

/** Puts a changed scene back, and keeps the rest of the note. */
export function withSketchJson(
  path: string,
  contents: string,
  json: string,
): string {
  if (!isSketchNote(path)) return json;
  const scene = JSON.stringify(JSON.parse(json));
  const texts = textLines(json);
  const source = contents.trim() ? contents : emptySketchNote();
  const packed = source.replace(
    DRAWING,
    (_all, before, fence, form, _body, end) =>
      `${before}${fence}${
        form === "json"
          ? json.trimEnd()
          : (
              LZString.compressToBase64(scene).match(
                new RegExp(`.{1,${LINE}}`, "g"),
              ) ?? []
            ).join("\n\n")
      }${end}`,
  );
  return packed.replace(
    TEXTS,
    (_all, before, heading) => `${before}${heading}${texts}`,
  );
}

/** Written text of a drawing, so that search and links find it. */
function textLines(json: string): string {
  const { elements = [] } = JSON.parse(json) as {
    elements?: {
      type?: string;
      id?: string;
      text?: string;
      originalText?: string;
      isDeleted?: boolean;
    }[];
  };
  return elements
    .filter(({ type, isDeleted }) => type === "text" && !isDeleted)
    .map(
      ({ id, text, originalText }) => `${originalText ?? text ?? ""} ^${id}\n`,
    )
    .join("\n");
}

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

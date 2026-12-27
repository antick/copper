/** What Copper can do with a file, judged by its name. */
export type FileKind =
  | "markdown"
  | "text"
  | "code"
  | "data"
  | "image"
  | "pdf"
  | "canvas"
  | "sketch"
  | "audio"
  | "video"
  /** Listed, but opened in another app. */
  | "other";

const extensions = (names: string) => new Set(names.split(" "));
const TEXT = extensions("txt text log csv tsv ics");
const DATA = extensions("json jsonc yaml yml toml xml ini cfg conf");
const CODE = extensions(
  "mdx js jsx mjs cjs ts tsx css scss less html htm py rb rs go java kt kts c h cpp cc cxx hpp cs php sh bash zsh fish sql graphql gql vue svelte",
);

const MIME_TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  bmp: "image/bmp",
  avif: "image/avif",
  svg: "image/svg+xml",
  pdf: "application/pdf",
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  wav: "audio/wav",
  ogg: "audio/ogg",
  oga: "audio/ogg",
  opus: "audio/ogg",
  flac: "audio/flac",
  weba: "audio/webm",
  mp4: "video/mp4",
  m4v: "video/mp4",
  webm: "video/webm",
  ogv: "video/ogg",
  mov: "video/quicktime",
};

/** Sketches that carry their drawing inside a note. */
export const isSketchNote = (path: string) => /\.excalidraw\.md$/i.test(path);

export function fileExtension(path: string): string {
  return /[^/\\]\.([^./\\]+)$/.exec(path)?.[1].toLowerCase() ?? "";
}

export const mimeTypeOf = (path: string): string | undefined =>
  MIME_TYPES[fileExtension(path)];

/** The kind of a file name, or nothing when the name does not tell. */
export function kindOfName(path: string): FileKind | undefined {
  if (isSketchNote(path)) return "sketch";
  const extension = fileExtension(path);
  if (extension === "md" || extension === "markdown") return "markdown";
  if (extension === "canvas") return "canvas";
  if (extension === "excalidraw") return "sketch";
  if (TEXT.has(extension)) return "text";
  if (DATA.has(extension)) return "data";
  if (CODE.has(extension)) return "code";
  if (extension === "pdf") return "pdf";
  const media = MIME_TYPES[extension]?.split("/")[0];
  return media === "image" || media === "audio" || media === "video"
    ? media
    : undefined;
}

/** Files that open in the text editor. */
export const isEditorKind = (kind: FileKind | undefined): boolean =>
  kind === "markdown" || kind === "text" || kind === "code" || kind === "data";

/** Files that hold text, also when a drawing or a table shows it. */
export const isTextKind = (kind: FileKind): boolean =>
  isEditorKind(kind) || kind === "canvas" || kind === "sketch";

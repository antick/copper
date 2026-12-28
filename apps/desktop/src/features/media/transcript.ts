/** The text of a recording as it stands in a note. */

import type { SpokenPart } from "../../../shared/speech";
import {
  linkedPath,
  linkTarget,
  relativePath,
  resolveVaultPath,
} from "../../../shared/vault-links";

/** A part goes on until a sentence ends after this many seconds. */
const SHORT = 8;
const LONG = 30;

export const clock = (seconds: number) => {
  const whole = Math.floor(seconds);
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor(whole / 60) % 60;
  const rest = String(whole % 60).padStart(2, "0");
  return hours
    ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}`
    : `${minutes}:${rest}`;
};

/** Joins pieces to whole sentences, so there are not too many times. */
export function joinParts(parts: readonly SpokenPart[]): SpokenPart[] {
  const joined: SpokenPart[] = [];
  let open: SpokenPart | undefined;
  for (const part of parts) {
    // A pause is a good place to start again.
    if (open && part.from - open.to > 2) open = undefined;
    if (open) {
      open.text += ` ${part.text}`;
      open.to = part.to;
    } else {
      open = { ...part };
      joined.push(open);
    }
    const length = open.to - open.from;
    if (
      length > LONG ||
      (length > SHORT && /[.!?…。！？]["”’»)]?$/.test(open.text))
    )
      open = undefined;
  }
  return joined;
}

/** Speech has no Markdown in it. */
const plain = (text: string) =>
  text.replace(/\s+/g, " ").replace(/[\\`*_[\]<>#$]/g, "\\$&");

export function transcriptOf(
  note: string,
  recording: string,
  parts: readonly SpokenPart[],
): string {
  const target = linkTarget(relativePath(note, recording));
  return joinParts(parts)
    .map(
      ({ from, text }) =>
        `[${clock(from)}](${target}#t=${Math.floor(from)}) ${plain(text)}`,
    )
    .join("\n\n");
}

const nameOf = (path: string) => path.split("/").at(-1) ?? path;
const folderOf = (path: string) => path.split("/").slice(0, -1).join("/");

/**
 * Whether the note already has the text of this recording. Only lines as
 * `transcriptOf` writes them count, not a link of the user to a time.
 */
export function hasTranscript(
  contents: string,
  note: string,
  recording: string,
): boolean {
  const folder = folderOf(note);
  return [
    ...contents.matchAll(/^\[\d+(?::\d\d){1,2}\]\(<?([^)>]*)#t=\d+>?\) \S/gm),
  ].some(
    ([, file]) => resolveVaultPath(folder, linkedPath(file)) === recording,
  );
}

/** Puts the text below the recording. Nothing that is there changes. */
export function withTranscript(
  contents: string,
  note: string,
  recording: string,
  transcript: string,
): string {
  const name = nameOf(recording);
  const lines = contents.split("\n");
  const lineWith = (is: (file: string) => boolean) =>
    lines.findIndex((line) =>
      [
        ...line.matchAll(/!\[\[([^\]|#]+)[^\]]*\]\]|!\[[^\]]*\]\(<?([^)>#]+)/g),
      ].some(([, wiki, link]) => is((wiki ?? linkedPath(link)).trim())),
    );
  // Another folder can have a recording with the same name.
  const exact = lineWith(
    (file) =>
      file === recording ||
      resolveVaultPath(folderOf(note), file) === recording,
  );
  let at = exact < 0 ? lineWith((file) => nameOf(file) === name) : exact;
  if (at < 0)
    return `${contents.trimEnd()}${contents.trim() ? "\n\n" : ""}${transcript}\n`;
  // A quote or a callout stays in one piece.
  const isQuote = (line = "") => /^\s*>/.test(line);
  if (isQuote(lines[at])) while (isQuote(lines[at + 1])) at++;
  const after = lines.slice(at + 1);
  return [
    ...lines.slice(0, at + 1),
    "",
    transcript,
    ...(after[0]?.trim() ? [""] : []),
    ...(after.length ? after : [""]),
  ].join("\n");
}

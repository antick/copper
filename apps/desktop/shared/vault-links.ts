/** Path helpers for Markdown links between Vault files. */

import { ARCHIVE_DIR } from "./task-paths";

export function isArchivedNote(path: string): boolean {
  return path.startsWith(`${ARCHIVE_DIR}/`);
}

/**
 * Where a note belongs when it is not archived. Archiving keeps a note's
 * relative links as they are, so they lead from this place.
 */
export function unarchivedPath(path: string): string {
  return isArchivedNote(path) ? path.slice(ARCHIVE_DIR.length + 1) : path;
}

function segments(path: string): string[] {
  return path.split("/").filter((part) => part && part !== ".");
}

/** Relative path from a note to a file, for a Markdown link. */
export function relativePath(fromNote: string, to: string): string {
  const from = segments(fromNote).slice(0, -1);
  const target = segments(to);
  let common = 0;
  while (
    common < from.length &&
    common < target.length - 1 &&
    from[common] === target[common]
  ) {
    common += 1;
  }
  return [...from.slice(common).map(() => ".."), ...target.slice(common)].join(
    "/",
  );
}

/** Encodes a path for a Markdown link target without angle brackets. */
export function linkTarget(path: string): string {
  return encodeURI(path).replace(/[()#?]/g, (character) =>
    `%${character.charCodeAt(0).toString(16)}`.toUpperCase(),
  );
}

/** The path that a link destination means, as `linkTarget` wrote it. */
export function linkedPath(destination: string): string {
  try {
    return decodeURIComponent(destination);
  } catch {
    // A stray percent sign is part of the name.
    return destination;
  }
}

/** Resolves `target` against a folder, or null when it leaves the Vault. */
export function resolveVaultPath(
  folder: string,
  target: string,
): string | null {
  const parts = segments(folder);
  for (const part of segments(target)) {
    if (part === "..") {
      if (parts.length === 0) return null;
      parts.pop();
    } else parts.push(part);
  }
  return parts.join("/");
}

/**
 * Regular expression source for where a Markdown link leads: any text in angle
 * brackets, or text without spaces whose brackets come in pairs.
 */
export const LINK_DESTINATION = String.raw`<[^<>\n]+>|(?:\\.|[^\s()\\]|\([^\s()]*\))+`;
/**
 * What comes before a link's destination, and the destination: `](path` or a
 * line that names one, `[name]: path`. Footnotes start with `[^` instead.
 */
export const LINK_TARGET = new RegExp(
  String.raw`(\]\(|^ {0,3}\[[^\]^\n][^\]\n]*\]:[ \t]*)(${LINK_DESTINATION})`,
  "gm",
);

/** A link destination without the angle brackets around it. */
export function bareDestination(raw: string): string {
  return raw.replace(/^<|>$/g, "");
}

/**
 * Updates a note's Markdown links to one file after the note, the file or
 * both moved. Fragments such as `#page=3` and all other links stay the same.
 * `file.from` can also be a check on the path a link leads to, which is null
 * when it leaves the Vault, and on the link's own text.
 */
export function relinkFile(
  markdown: string,
  note: { from: string; to: string },
  file: {
    from: string | ((path: string | null, target: string) => boolean);
    to: string;
  },
): string {
  const { from } = file;
  const matches =
    typeof from === "string" ? (path: unknown) => path === from : from;
  const folder = segments(note.from).slice(0, -1).join("/");
  return markdown.replace(LINK_TARGET, (whole, open: string, raw: string) => {
    const target = bareDestination(raw);
    if (/^([a-z][a-z\d+.-]*:|[#/])/i.test(target)) return whole;
    const hash = target.indexOf("#");
    const encoded = hash < 0 ? target : target.slice(0, hash);
    let decoded: string;
    try {
      decoded = decodeURIComponent(encoded);
    } catch {
      decoded = encoded;
    }
    if (!matches(resolveVaultPath(folder, decoded), decoded)) return whole;
    const fragment = hash < 0 ? "" : target.slice(hash);
    return `${open}${linkTarget(relativePath(note.to, file.to))}${fragment}`;
  });
}

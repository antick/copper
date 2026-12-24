/** Path helpers for Markdown links between Vault files. */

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

const LINK_TARGET = /(\]\()(<[^>\n]+>|[^)\s]+)/g;

/**
 * Updates a note's Markdown links to one file after the note, the file or
 * both moved. Fragments such as `#page=3` and all other links stay the same.
 */
export function relinkFile(
  markdown: string,
  note: { from: string; to: string },
  file: { from: string; to: string },
): string {
  const folder = segments(note.from).slice(0, -1).join("/");
  return markdown.replace(LINK_TARGET, (whole, open: string, raw: string) => {
    const target = raw.replace(/^<|>$/g, "");
    if (/^([a-z][a-z\d+.-]*:|[#/])/i.test(target)) return whole;
    const hash = target.indexOf("#");
    const encoded = hash < 0 ? target : target.slice(0, hash);
    let decoded: string;
    try {
      decoded = decodeURIComponent(encoded);
    } catch {
      decoded = encoded;
    }
    if (resolveVaultPath(folder, decoded) !== file.from) return whole;
    const fragment = hash < 0 ? "" : target.slice(hash);
    return `${open}${linkTarget(relativePath(note.to, file.to))}${fragment}`;
  });
}

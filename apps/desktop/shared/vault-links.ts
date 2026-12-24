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

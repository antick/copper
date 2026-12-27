import { fitsWikiLink } from "../../shared/note-links";
import { linkTarget, relativePath } from "../../shared/vault-links";

export function fileName(path: string): string {
  return path.split("/").at(-1) ?? path;
}

export function fileStem(path: string): string {
  const name = fileName(path);
  return name.replace(/\.[^.]+$/, "") || name;
}

/**
 * A link to a note. Another one can have its name, so the folder is in it. Signs
 * such as `#` have a meaning in a wiki link, so those names get a Markdown link.
 */
export function noteLink(
  path: string,
  /** Vault path of the note with the link. A Markdown link starts there. */
  from = "",
): string {
  const place = path.replace(/\.(md|markdown)$/i, "");
  const stem = fileStem(path);
  if (!fitsWikiLink(place))
    return `[${stem.replace(/[[\]\\]/g, "\\$&")}](${linkTarget(relativePath(from, path))})`;
  return place === stem ? `[[${stem}]]` : `[[${place}|${stem}]]`;
}

export function fileName(path: string): string {
  return path.split("/").at(-1) ?? path;
}

export function fileStem(path: string): string {
  const name = fileName(path);
  return name.replace(/\.[^.]+$/, "") || name;
}

/** A link to a note. Another one can have its name, so the folder is in it. */
export function noteLink(path: string): string {
  const place = path.replace(/\.(md|markdown)$/i, "");
  const stem = fileStem(path);
  return place === stem ? `[[${stem}]]` : `[[${place}|${stem}]]`;
}

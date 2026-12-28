/** The template that new notes of a folder start from. They live in the session. */
export type FolderTemplates = Record<string, string>;

const MAX_FOLDERS = 1000;
const UNSAFE = ["__proto__", "prototype", "constructor"];

export function normalizeFolderTemplates(value: unknown): FolderTemplates {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value)
      .filter(
        ([folder, template]) =>
          folder &&
          !UNSAFE.includes(folder) &&
          typeof template === "string" &&
          template,
      )
      .slice(0, MAX_FOLDERS),
  );
}

/** The nearest folder of a path that has a template, starting with itself. */
export function templateFolder(
  templates: FolderTemplates,
  folder: string,
): string | undefined {
  const parts = folder.split("/").filter(Boolean);
  for (; parts.length; parts.pop()) {
    const place = parts.join("/");
    if (Object.hasOwn(templates, place)) return place;
  }
  return undefined;
}

/** Follows a renamed folder or template. */
export function renameFolderTemplates(
  templates: FolderTemplates,
  from: string,
  to: string,
): FolderTemplates {
  const moved = (path: string) =>
    path === from || path.startsWith(`${from}/`)
      ? to + path.slice(from.length)
      : path;
  // A deleted folder can have had the new name, and its choice is still here.
  const isOld = (folder: string) =>
    moved(folder) === folder && (folder === to || folder.startsWith(`${to}/`));
  return Object.fromEntries(
    Object.entries(templates)
      .filter(([folder]) => !isOld(folder))
      .map(([folder, template]) => [moved(folder), moved(template)]),
  );
}

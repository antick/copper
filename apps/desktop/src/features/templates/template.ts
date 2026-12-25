/** Templates are ordinary notes in the templates folder. */

const TOKENS: Record<string, (date: Date) => string> = {
  YYYY: (date) => String(date.getFullYear()),
  MMMM: (date) => date.toLocaleDateString("en", { month: "long" }),
  MMM: (date) => date.toLocaleDateString("en", { month: "short" }),
  MM: (date) => two(date.getMonth() + 1),
  dddd: (date) => date.toLocaleDateString("en", { weekday: "long" }),
  ddd: (date) => date.toLocaleDateString("en", { weekday: "short" }),
  DD: (date) => two(date.getDate()),
  D: (date) => String(date.getDate()),
  HH: (date) => two(date.getHours()),
  mm: (date) => two(date.getMinutes()),
};
const two = (value: number) => String(value).padStart(2, "0");

/** Formats a date. Text in square brackets is kept as it is. */
export function formatTemplateDate(date: Date, format: string): string {
  return format.replace(
    /\[([^\]]*)\]|YYYY|MMMM|MMM|MM|dddd|ddd|DD|D|HH|mm/g,
    (token, literal?: string) => literal ?? TOKENS[token]?.(date) ?? token,
  );
}

/** Fills in `{{title}}`, `{{date}}`, `{{time}}` and `{{date:FORMAT}}`. */
export function fillTemplate(
  template: string,
  { title, now = new Date() }: { title: string; now?: Date },
): string {
  return template.replace(
    /\{\{\s*(title|date|time)\s*(?::([^{}\n]*))?\}\}/gi,
    (_whole, name: string, format?: string) => {
      const key = name.toLowerCase();
      if (key === "title") return title;
      return formatTemplateDate(
        now,
        format?.trim() || (key === "date" ? "YYYY-MM-DD" : "HH:mm"),
      );
    },
  );
}

/** Templates are for making notes, so lists of the whole Vault leave them out. */
export function withoutTemplates<T extends { path: string }>(
  notes: readonly T[],
  folder: string,
): T[] {
  return notes.filter((note) => !note.path.startsWith(`${folder}/`));
}

/** Notes in the templates folder, by name. */
export function templatePaths(
  paths: readonly string[],
  folder: string,
): string[] {
  return paths
    .filter(
      (path) => path.startsWith(`${folder}/`) && /\.(md|markdown)$/i.test(path),
    )
    .sort((a, b) => a.localeCompare(b));
}

/** What a template is called: its path in the folder without `.md`. */
export function templateName(path: string, folder: string): string {
  return path.slice(folder.length + 1).replace(/\.(md|markdown)$/i, "");
}

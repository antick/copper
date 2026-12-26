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

export interface TemplateQuestion {
  name: string;
  /** Answers to choose from. Empty for any text. */
  choices: string[];
  /** The answer that is filled in at first. */
  first: string;
}

const ASK =
  /\{\{\s*ask\s*:\s*([^{}|=\n]+?)\s*(?:=([^{}|\n]*))?(?:\|([^{}\n]*))?\}\}/gi;
const CONDITION =
  /\{\{\s*if\s+([^{}=!\n]+?)\s*(?:(!?=)\s*([^{}\n]*?))?\s*\}\}|\{\{\s*(else|end)\s*\}\}/gi;

/** The questions of a template, each one once: `{{ask:Name=first|a,b}}`. */
export function templateQuestions(template: string): TemplateQuestion[] {
  const found = new Map<string, TemplateQuestion>();
  const add = (name: string, first = "", choices: string[] = []) => {
    const key = name.trim().toLowerCase();
    const known = found.get(key);
    if (!known) found.set(key, { name: name.trim(), first, choices });
    else {
      if (!known.choices.length) known.choices = choices;
      if (!known.first) known.first = first;
    }
  };
  for (const [, name, first = "", choices = ""] of template.matchAll(ASK))
    add(
      name,
      first.trim(),
      choices
        .split(",")
        .map((choice) => choice.trim())
        .filter(Boolean),
    );
  // A condition can use an answer that is not in the text itself.
  for (const [, name] of template.matchAll(CONDITION))
    if (name && name.toLowerCase() !== "title") add(name);
  return [...found.values()];
}

/** Keeps the parts of a template whose condition holds. */
function chooseParts(template: string, answer: (name: string) => string) {
  let text = "";
  let at = 0;
  // One entry for each open condition: whether its text is kept now.
  const open: { holds: boolean; outside: boolean }[] = [];
  const kept = () => open.every(({ holds, outside }) => holds && outside);
  for (const match of template.matchAll(CONDITION)) {
    const piece = template.slice(at, match.index);
    if (kept()) text += piece;
    at = match.index + match[0].length;
    // A condition on a line of its own leaves no empty line behind.
    const lineStart = /(?:^|\n)[ \t]*$/.test(template.slice(0, match.index));
    if (lineStart && template[at] === "\n") at += 1;
    const word = match[4]?.toLowerCase();
    const last = open.at(-1);
    if (word === "end") open.pop();
    else if (word === "else") {
      if (last) last.holds = !last.holds;
    } else {
      const value = answer(match[1]);
      const same =
        value.toLowerCase() === (match[3] ?? "").trim().toLowerCase();
      open.push({
        outside: true,
        holds: match[2] ? (match[2] === "=" ? same : !same) : value !== "",
      });
    }
  }
  return text + (kept() ? template.slice(at) : "");
}

/**
 * Fills in `{{title}}`, `{{date}}`, `{{time}}`, `{{date:FORMAT}}` and the
 * answers to questions, and keeps the parts whose condition holds.
 */
export function fillTemplate(
  template: string,
  {
    title,
    now = new Date(),
    answers = {},
  }: { title: string; now?: Date; answers?: Readonly<Record<string, string>> },
): string {
  const given = new Map(
    Object.entries(answers).map(([name, value]) => [name.toLowerCase(), value]),
  );
  const answer = (name: string) =>
    name.trim().toLowerCase() === "title"
      ? title
      : (given.get(name.trim().toLowerCase()) ?? "").trim();
  return chooseParts(template, answer)
    .replace(ASK, (_whole, name: string) => answer(name))
    .replace(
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

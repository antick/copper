import { parseDocument, stringify as stringifyYaml } from "yaml";
import { CopperError } from "../errors";

export interface Frontmatter {
  raw: string;
  body: string;
  values: Record<string, unknown>;
}

/**
 * Frontmatter starts at the first byte with `---` and ends at the next line
 * that starts with `---`. The renderer mirrors this rule and the error format
 * in `src/features/editor/frontmatter-problem.ts`.
 */
export function parseFrontmatter(source: string): Frontmatter {
  if (!source.startsWith("---")) {
    return { raw: "", body: source, values: {} };
  }
  const end = source.indexOf("\n---", 3);
  if (end < 0) {
    throw invalidFrontmatter(1, "The closing --- line is missing.");
  }
  // Parsing from just after the opening dashes keeps the parser's line
  // numbers equal to file line numbers.
  const document = parseDocument(source.slice(3, end));
  const error = document.errors[0];
  if (error) {
    throw invalidFrontmatter(
      error.linePos?.[0].line ?? 1,
      shortReason(error.message),
    );
  }
  const raw = source.slice(3, end).replace(/^\n+|\n+$/g, "");
  const body = source.slice(end + 4).replace(/^\r?\n/, "");
  let parsed: unknown;
  try {
    parsed = document.toJS();
  } catch (cause) {
    throw invalidFrontmatter(
      1,
      shortReason(cause instanceof Error ? cause.message : String(cause)),
    );
  }
  const values =
    parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  return { raw, body, values };
}

function invalidFrontmatter(line: number, reason: string) {
  return CopperError.invalid(`Invalid frontmatter on line ${line}: ${reason}`);
}

/** Drops the parser's "at line N, column M:" suffix and code excerpt. */
export function shortReason(message: string): string {
  const first = message.split("\n")[0] ?? message;
  const reason = first.replace(/ at line \d+, column \d+:?$/, "").trim();
  return /[.!?]$/.test(reason) ? reason : `${reason}.`;
}

export function writeFrontmatter(
  frontmatter: Frontmatter,
  original: string,
): string {
  if (
    Object.keys(frontmatter.values).length === 0 &&
    frontmatter.raw.length === 0
  ) {
    return frontmatter.body;
  }
  const yaml = stringifyYaml(frontmatter.values);
  const next = `---\n${yaml}---\n${frontmatter.body}`;
  return next === original ? original : next;
}

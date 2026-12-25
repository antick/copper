import { parseDocument } from "yaml";

export interface FrontmatterProblem {
  /** One-based file line of the problem. */
  line: number;
  reason: string;
}

/**
 * Finds the first YAML problem in a note's frontmatter. Uses the same block
 * rule as the main-process parser: the file starts with `---` and the block
 * ends at the next line that starts with `---`. Keep in sync with
 * `electron/native/markdown/frontmatter.ts`.
 */
export function findFrontmatterProblem(
  source: string,
): FrontmatterProblem | null {
  if (!source.startsWith("---")) return null;
  const end = source.indexOf("\n---", 3);
  if (end < 0) {
    return { line: 1, reason: "The closing --- line is missing." };
  }
  // The YAML text starts on file line 1 (after the opening dashes), so its
  // line numbers are already file line numbers.
  const error = parseDocument(source.slice(3, end)).errors[0];
  if (!error) return null;
  return {
    line: error.linePos?.[0].line ?? 1,
    reason: shortReason(error.message),
  };
}

/** Drops the parser's "at line N, column M:" suffix and code excerpt. */
export function shortReason(message: string): string {
  const first = message.split("\n")[0] ?? message;
  const reason = first.replace(/ at line \d+, column \d+:?$/, "").trim();
  return /[.!?]$/.test(reason) ? reason : `${reason}.`;
}

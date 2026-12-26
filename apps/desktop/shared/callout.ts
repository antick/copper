/** Callouts are quotes that start with `[!type]`, optionally with a title. */

export type CalloutTone = "blue" | "green" | "orange" | "red" | "purple";

const TONES: Record<string, CalloutTone> = {
  note: "blue",
  info: "blue",
  abstract: "blue",
  summary: "blue",
  todo: "blue",
  tip: "green",
  hint: "green",
  success: "green",
  done: "green",
  important: "purple",
  example: "purple",
  quote: "purple",
  question: "orange",
  help: "orange",
  warning: "orange",
  attention: "orange",
  caution: "red",
  danger: "red",
  error: "red",
  bug: "red",
  failure: "red",
};

export interface CalloutHead {
  type: string;
  tone: CalloutTone;
  title: string;
  /** `-` starts closed and `+` starts open. Without either it can't close. */
  fold?: "+" | "-";
  /** Length of `[!type]` with the space after it. */
  markLength: number;
}

/** Reads `[!type] Title`, the text of a quote's first line. */
export function calloutHead(text: string): CalloutHead | null {
  const match = /^\[!([a-z][a-z-]*)\]([+-])?[ \t]*(.*)$/i.exec(text);
  const type = match?.[1]?.toLowerCase() ?? "";
  if (!match || !Object.hasOwn(TONES, type)) return null;
  const title = match[3]?.trim() ?? "";
  return {
    type,
    tone: TONES[type],
    title: title || type[0].toUpperCase() + type.slice(1),
    markLength: match[0].length - (match[3]?.length ?? 0),
    ...(match[2] ? { fold: match[2] as "+" | "-" } : {}),
  };
}

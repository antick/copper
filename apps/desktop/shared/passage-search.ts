import type { SearchOptions } from "./find-lines";

export interface Passage {
  /** One-based line of the file. Boards have none. */
  line?: number;
  /** Heading above the line, or what of a board holds the text. */
  heading?: string;
  /** Id of the card, group or arrow on a board. */
  item?: string;
  /** Page of a PDF. It has no lines. */
  page?: number;
  /** Part of the line that is shown, with the place of the match in it. */
  text: string;
  from: number;
  to: number;
  /** The match as written, and its column in the line. */
  match: string;
  column: number;
}

export interface PassageOptions extends SearchOptions {
  archive?: boolean;
  /** Accept notes with any of the words. */
  any?: boolean;
  /** Only this note or board, with all of its passages. */
  path?: string;
}

/** Passages of each note in a list of results. */
export const PASSAGES = 20;
/** Passages of a note that is opened up. More would slow the window down. */
export const ALL_PASSAGES = 1_000;

import type { SearchOptions } from "./find-lines";

export interface Passage {
  /** One-based line of the file. Boards have none. */
  line?: number;
  /** Heading above the line, or what of a board holds the text. */
  heading?: string;
  /** Id of the card, group or arrow on a board. */
  item?: string;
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
}

/** Passages of one note that are sent to the search window. */
export const PASSAGES = 20;

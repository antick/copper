export interface ParagraphSuggestion {
  path: string;
  title: string;
  /** Zero-based line in the text below the properties. */
  from: number;
  text: string;
  id?: string;
  /** Name of the note in a wiki link, empty in the note itself. */
  link: string | null;
}

/** The property that puts a Library item on the reading list. */
export const READING_PROPERTY = "reading";
export const READING_STATES = ["unread", "reading", "done"] as const;
export type ReadingState = (typeof READING_STATES)[number];

export const readingState = (value: unknown): ReadingState | null =>
  READING_STATES.find((state) => state === value) ?? null;

/** Notes that Copper writes for a PDF and for a clipped page. */
export const PDF_NOTE = "library-item";
export const CLIP_NOTE = "web-clip";

export interface ReadingItem {
  kind: "pdf" | "page";
  /** What opens to read: the PDF, or the note of a clipped page. */
  path: string;
  /** The note with the state. */
  note: string;
  title: string;
  /** Nothing when the item is not on the list. */
  state: ReadingState | null;
  /** Site of a clipped page. */
  site?: string;
  /** Pages of a PDF, once Copper has read it. */
  pages?: number;
  /** Words of a clipped page that is on the list. */
  words?: number;
  mtimeNs: number;
}

export const siteOf = (address: unknown): string | undefined => {
  try {
    return new URL(String(address)).hostname.replace(/^www\./, "") || undefined;
  } catch {
    return undefined;
  }
};

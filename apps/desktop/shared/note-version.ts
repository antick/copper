/** An earlier text of a note that Copper kept on this computer. */
export interface NoteVersion {
  id: number;
  /** When it was replaced, in milliseconds. */
  saved: number;
  size: number;
  reason: "edit" | "encoding" | "agent";
}

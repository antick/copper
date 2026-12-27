/** An export that was asked for in the terminal. */
export interface ExportJob {
  vaultId: string;
  title: string;
  parts: { path: string; label: string }[];
  format: "pdf" | "html" | "docx" | "epub" | "site";
  look: "page" | "manuscript" | "book";
  contents: boolean;
  collection: boolean;
}

/**
 * Marks the page that makes the export. The page asks for the job itself,
 * because a long list of notes does not fit in the arguments of a process.
 */
export const EXPORT_FLAG = "--copper-export";

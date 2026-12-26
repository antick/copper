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

const FLAG = "--copper-export=";
export const exportArgument = (job: ExportJob) =>
  `${FLAG}${encodeURIComponent(JSON.stringify(job))}`;
export function readExportArgument(args: readonly string[]): ExportJob | null {
  const found = args.find((arg) => arg.startsWith(FLAG));
  try {
    return found
      ? (JSON.parse(decodeURIComponent(found.slice(FLAG.length))) as ExportJob)
      : null;
  } catch {
    return null;
  }
}

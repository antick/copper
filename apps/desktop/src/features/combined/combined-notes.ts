import { requestApp } from "@/lib/app-requests";
import { fileStem } from "@/lib/paths";
import { COMBINED } from "../../../shared/note-parts";

/** A note that lists other notes, to write them as one page. */
export function combinedContents(paths: readonly string[]): string {
  const stems = paths.map(fileStem);
  const links = paths.map((path, at) => {
    const stem = stems[at] ?? "";
    // Two notes with one name need their folder too.
    return stems.indexOf(stem) === stems.lastIndexOf(stem)
      ? `- [[${stem}]]`
      : `- [[${path.replace(/\.(md|markdown)$/i, "")}|${stem}]]`;
  });
  return `---\n${COMBINED}: true\n---\n\n${links.join("\n")}\n`;
}

/** Makes a note that lists these notes and opens it as one page. */
export const writeAsOnePage = (
  paths: readonly string[],
  title: string,
  folder: string,
) =>
  requestApp("new-note", {
    title,
    contents: combinedContents(paths),
    folder,
  });

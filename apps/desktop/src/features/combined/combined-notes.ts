import { requestApp } from "@/lib/app-requests";
import { fileStem } from "@/lib/paths";
import { COMBINED } from "../../../shared/note-parts";

/** A list of links to notes. */
export const linkList = (paths: readonly string[]) =>
  paths
    .map((path) => {
      // Another note can have the same name, so the folder is in the link.
      const place = path.replace(/\.(md|markdown)$/i, "");
      const stem = fileStem(path);
      return place === stem ? `- [[${stem}]]` : `- [[${place}|${stem}]]`;
    })
    .join("\n");

/** A note that lists other notes, to write them as one page. */
export const combinedContents = (paths: readonly string[]) =>
  `---\n${COMBINED}: true\n---\n\n${linkList(paths)}\n`;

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

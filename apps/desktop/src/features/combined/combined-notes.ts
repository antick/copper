import { requestApp } from "@/lib/app-requests";
import { noteLink } from "@/lib/paths";
import { COMBINED } from "../../../shared/note-parts";

/** A list of links to notes, for a note at a place in the Vault. */
export const linkList = (paths: readonly string[], from = "") =>
  paths.map((path) => `- ${noteLink(path, from)}`).join("\n");

/** A note that lists other notes, to write them as one page. */
export const combinedContents = (paths: readonly string[], folder = "") =>
  `---\n${COMBINED}: true\n---\n\n${linkList(paths, `${folder}/${COMBINED}`)}\n`;

/** Makes a note that lists these notes and opens it as one page. */
export const writeAsOnePage = (
  paths: readonly string[],
  title: string,
  folder: string,
) =>
  requestApp("new-note", {
    title,
    contents: combinedContents(paths, folder),
    folder,
  });

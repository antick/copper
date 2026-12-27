import { ARCHIVE_DIR, COPPER_DIR } from "../../shared/task-paths";

export const visibleNotes = (column = "path") =>
  `(${column} NOT GLOB '${COPPER_DIR}/*' AND ${column} NOT GLOB '${ARCHIVE_DIR}/${COPPER_DIR}/*')`;

/** Leaves out notes in folders the user hid from the Vault. */
export function visibleFolders(
  folders: readonly string[],
  column = "path",
): string {
  return folders
    .map((folder) => {
      const prefix = `${folder}/`;
      return ` AND substr(${column}, 1, ${[...prefix].length}) <> '${prefix.replaceAll("'", "''")}'`;
    })
    .join("");
}

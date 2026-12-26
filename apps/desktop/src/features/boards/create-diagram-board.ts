import type { QueryClient } from "@tanstack/react-query";
import { uniqueDrawingPath } from "@/features/boards/drawing-files";
import { newId } from "@/features/boards/json-canvas";
import { collectSupportedFilePaths } from "@/features/file-tree/types";
import { copper } from "@/lib/copper";
import { fileStem } from "@/lib/paths";
import { type Diagram, diagramBoard } from "../../../shared/diagram";

/** Saves a diagram as a new board beside its note and returns the path. */
export async function createDiagramBoard(
  queryClient: QueryClient,
  vaultId: string,
  notePath: string,
  diagram: Diagram,
): Promise<string> {
  const tree = await copper.files.tree(vaultId);
  const path = uniqueDrawingPath(
    "canvas",
    notePath.split("/").slice(0, -1).join("/"),
    new Set(collectSupportedFilePaths(tree)),
    `${fileStem(notePath)} board`,
  );
  await copper.files.createFile(vaultId, path, diagramBoard(diagram, newId));
  await queryClient.invalidateQueries({ queryKey: ["vault", vaultId] });
  return path;
}

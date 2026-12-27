import type { ReactNode } from "react";
import { placeItems } from "@/features/file-tree/file-place-items";
import { FileTreeContextMenu } from "@/features/file-tree/file-tree-menu";
import { useLocks } from "@/features/locks/locks";
import { kindOfName } from "../../../shared/file-kinds";

export interface NoteFileActions {
  onRename: (path: string, returnFocus?: () => void) => void;
  onArchive: (path: string) => void;
  onRestore: (path: string) => void;
  onTrash: (path: string) => void;
  vaultId?: string;
}

export function NoteContextMenu({
  children,
  path,
  actions,
  onPin,
}: {
  children: ReactNode;
  path: string;
  actions?: NoteFileActions;
  onPin?: (path: string) => void;
}) {
  const locks = useLocks(actions?.vaultId);
  if (!actions) return children;
  return (
    <FileTreeContextMenu
      isFolder={false}
      fileKind={kindOfName(path)}
      archived={path.startsWith("Archive/")}
      onOpen={onPin ? () => onPin(path) : undefined}
      onNewNote={() => undefined}
      onNewFolder={() => undefined}
      onRename={(returnFocus) => actions.onRename(path, returnFocus)}
      onArchive={() => actions.onArchive(path)}
      onRestore={() => actions.onRestore(path)}
      onTrash={() => actions.onTrash(path)}
      places={
        actions.vaultId
          ? placeItems(actions.vaultId, path, false, locks)
          : undefined
      }
    >
      {children}
    </FileTreeContextMenu>
  );
}

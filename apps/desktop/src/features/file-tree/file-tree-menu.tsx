import * as ContextMenu from "@radix-ui/react-context-menu";
import { type ReactNode, useRef } from "react";
import type { PlaceItem } from "@/features/file-tree/file-place-items";
import type { SupportedFileKind } from "@/features/file-tree/types";

export function FileTreeContextMenu({
  children,
  isFolder,
  isRoot = false,
  fileKind,
  archived = false,
  onNewNote,
  onNewFolder,
  onRename,
  onArchive,
  onRestore,
  onTrash,
  onOpen,
  onOpenLibraryNote,
  onNewDrawing,
  onStyle,
  onExport,
  onCombine,
  onHide,
  onTemplate,
  onCards,
  places = [],
}: {
  children: ReactNode;
  isFolder: boolean;
  isRoot?: boolean;
  fileKind?: SupportedFileKind;
  archived?: boolean;
  onNewNote: (returnFocus?: () => void) => void;
  onNewFolder: (returnFocus?: () => void) => void;
  onRename: (returnFocus?: () => void) => void;
  onArchive: () => void;
  onRestore: () => void;
  onTrash: () => void;
  onOpen?: () => void;
  onOpenLibraryNote?: () => void;
  onNewDrawing?: (kind: "canvas" | "sketch") => void;
  onExport?: (returnFocus: () => void) => void;
  /** Shows the notes of a folder as one page. */
  onCombine?: () => void;
  onStyle?: (returnFocus: () => void) => void;
  onHide?: () => void;
  /** Chooses what new notes of a folder start with. */
  onTemplate?: (returnFocus: () => void) => void;
  onCards?: () => void;
  /** Entries for the place of the file, such as moving it. */
  places?: PlaceItem[];
}) {
  const trigger = useRef<HTMLSpanElement>(null);
  const returnFocus = () => trigger.current?.focus();
  return (
    <ContextMenu.Root>
      <ContextMenu.Trigger ref={trigger} asChild>
        {children}
      </ContextMenu.Trigger>
      <ContextMenu.Portal>
        <ContextMenu.Content className="copper-menu">
          {onOpen ? (
            <ContextMenu.Item className="copper-menu-item" onSelect={onOpen}>
              Open in new tab
            </ContextMenu.Item>
          ) : null}
          {onOpenLibraryNote ? (
            <ContextMenu.Item
              className="copper-menu-item"
              onSelect={onOpenLibraryNote}
            >
              Open library note
            </ContextMenu.Item>
          ) : null}
          {isFolder ? (
            <>
              <ContextMenu.Item
                className="copper-menu-item"
                onSelect={() => onNewNote(returnFocus)}
              >
                New note
              </ContextMenu.Item>
              <ContextMenu.Item
                className="copper-menu-item"
                onSelect={() => onNewFolder(returnFocus)}
              >
                New folder
              </ContextMenu.Item>
              {onExport && (
                <ContextMenu.Item
                  className="copper-menu-item"
                  onSelect={() => onExport(returnFocus)}
                >
                  Export notes…
                </ContextMenu.Item>
              )}
              {onCombine ? (
                <ContextMenu.Item
                  className="copper-menu-item"
                  onSelect={onCombine}
                >
                  Write as one page
                </ContextMenu.Item>
              ) : null}
              {onCards ? (
                <ContextMenu.Item
                  className="copper-menu-item"
                  onSelect={onCards}
                >
                  Show as cards
                </ContextMenu.Item>
              ) : null}
              {onNewDrawing ? (
                <>
                  <ContextMenu.Item
                    className="copper-menu-item"
                    onSelect={() => onNewDrawing("canvas")}
                  >
                    New board
                  </ContextMenu.Item>
                  <ContextMenu.Item
                    className="copper-menu-item"
                    onSelect={() => onNewDrawing("sketch")}
                  >
                    New sketch
                  </ContextMenu.Item>
                </>
              ) : null}
            </>
          ) : null}
          {!isRoot ? (
            <>
              <ContextMenu.Item
                className="copper-menu-item"
                onSelect={() => onRename(returnFocus)}
              >
                Rename
              </ContextMenu.Item>
              {isFolder && onStyle ? (
                <ContextMenu.Item
                  className="copper-menu-item"
                  onSelect={() => onStyle(returnFocus)}
                >
                  Icon and color…
                </ContextMenu.Item>
              ) : null}
              {isFolder && onTemplate ? (
                <ContextMenu.Item
                  className="copper-menu-item"
                  onSelect={() => onTemplate(returnFocus)}
                >
                  Template for new notes…
                </ContextMenu.Item>
              ) : null}
              {isFolder && onHide ? (
                <ContextMenu.Item
                  className="copper-menu-item"
                  onSelect={onHide}
                >
                  Hide folder
                </ContextMenu.Item>
              ) : null}
              {places.length ? (
                <>
                  <ContextMenu.Separator className="copper-menu-separator" />
                  {places.map(({ label, run }) => (
                    <ContextMenu.Item
                      key={label}
                      className="copper-menu-item"
                      onSelect={() => run(returnFocus)}
                    >
                      {label}
                    </ContextMenu.Item>
                  ))}
                  <ContextMenu.Separator className="copper-menu-separator" />
                </>
              ) : null}
              {!isFolder && fileKind === "markdown" ? (
                <ContextMenu.Item
                  className="copper-menu-item"
                  onSelect={archived ? onRestore : onArchive}
                >
                  {archived ? "Restore from Archive" : "Archive"}
                </ContextMenu.Item>
              ) : null}
              <ContextMenu.Item
                className="copper-menu-item copper-menu-item-danger"
                onSelect={onTrash}
              >
                Move to Trash…
              </ContextMenu.Item>
            </>
          ) : null}
        </ContextMenu.Content>
      </ContextMenu.Portal>
    </ContextMenu.Root>
  );
}

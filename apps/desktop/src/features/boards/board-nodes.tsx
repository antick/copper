import { useQuery } from "@tanstack/react-query";
import { Handle, type NodeProps, NodeResizer, Position } from "@xyflow/react";
import { BookOpen, FileText, Globe, Image as ImageIcon } from "lucide-react";
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { withoutFrontmatter } from "@/features/assistant/note-insertions";
import type { BoardNode } from "@/features/boards/board-flow";
import {
  type CopperShape,
  colorValue,
  type FileNode,
  type GroupNode,
  type LinkNode,
  type TextNode,
} from "@/features/boards/json-canvas";
import { MarkdownBlock } from "@/features/boards/markdown-block";
import { useLiveText } from "@/features/boards/use-live-text";
import { loadVaultImage } from "@/features/editor/load-vault-image";
import { copper } from "@/lib/copper";
import { subscribeToVaultFs } from "@/lib/copper/events";

/** Waits for the rest of a file that is still being written. */
const IMAGE_RELOAD_DELAY_MS = 300;

export interface BoardActions {
  vaultId: string;
  /** The board's own file, where relative links in its cards start. */
  boardPath: string;
  readOnly: boolean;
  /** Replaces a card's fields. A live edit is saved without an undo step. */
  updateCard: (
    id: string,
    fields: Record<string, unknown>,
    live?: boolean,
  ) => void;
  openFile: (path: string) => void;
  openLink: (url: string) => void;
  /** The card, group or arrow that should open for writing. */
  editing: string | null;
  onEditing: () => void;
  /** Moves the focus back to a card, group or arrow. */
  focusItem: (id: string) => void;
}

export const BoardActionsContext = createContext<BoardActions | null>(null);

function useBoardActions(): BoardActions {
  const actions = useContext(BoardActionsContext);
  if (!actions) throw new Error("Board cards need BoardActionsContext");
  return actions;
}

/** Starts an edit asked for with Enter, or for a new card. */
export function useEditRequest(
  actions: Pick<BoardActions, "editing" | "onEditing"> | null,
  id: string,
  start: () => void,
) {
  const requested = actions?.editing === id;
  // biome-ignore lint/correctness/useExhaustiveDependencies: once per request
  useEffect(() => {
    if (!requested) return;
    start();
    actions?.onEditing();
  }, [requested]);
}

const SIDES = [
  ["top", Position.Top],
  ["right", Position.Right],
  ["bottom", Position.Bottom],
  ["left", Position.Left],
] as const;

function Handles() {
  return (
    <>
      {SIDES.map(([id, position]) => (
        <Handle
          key={id}
          id={id}
          type="source"
          position={position}
          className="copper-board-handle"
        />
      ))}
    </>
  );
}

function CardFrame({
  selected,
  color,
  className,
  children,
  minWidth = 80,
  minHeight = 40,
  onDoubleClick,
}: {
  selected: boolean;
  color?: string;
  className: string;
  children: ReactNode;
  minWidth?: number;
  minHeight?: number;
  onDoubleClick?: () => void;
}) {
  const { readOnly } = useBoardActions();
  const accent = colorValue(color);
  return (
    <div
      className={`copper-board-card ${className}`}
      style={
        accent
          ? ({ "--card-accent": accent } as React.CSSProperties)
          : undefined
      }
      onDoubleClick={onDoubleClick}
    >
      <NodeResizer
        isVisible={selected && !readOnly}
        minWidth={minWidth}
        minHeight={minHeight}
        lineClassName="copper-board-resize-line"
        handleClassName="copper-board-resize-handle"
      />
      <div className="copper-board-card-content">{children}</div>
      <Handles />
    </div>
  );
}

function shapeClass(shape: CopperShape | undefined) {
  return shape ? `copper-board-shape-${shape}` : "copper-board-text";
}

export function TextCard({ id, data, selected }: NodeProps<BoardNode>) {
  const card = data.card as TextNode;
  const actions = useBoardActions();
  const { updateCard, readOnly, focusItem, vaultId, boardPath, openFile } =
    actions;
  const text = useLiveText(card.text ?? "", (value, live) =>
    updateCard(id, { text: value }, live),
  );
  const { editing } = text;
  useEditRequest(actions, id, text.start);
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (editing) field.current?.focus();
  }, [editing]);
  return (
    <CardFrame
      selected={selected}
      color={card.color}
      className={shapeClass(card.copperShape)}
      onDoubleClick={() => !readOnly && !editing && text.start()}
    >
      {editing ? (
        <textarea
          ref={field}
          className="copper-board-text-field nodrag nowheel"
          aria-label="Card text"
          value={text.draft}
          onChange={(event) => text.change(event.target.value)}
          onBlur={text.commit}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              text.cancel();
              focusItem(id);
            } else if (
              event.key === "Enter" &&
              (event.metaKey || event.ctrlKey)
            ) {
              text.commit();
              focusItem(id);
            }
            event.stopPropagation();
          }}
        />
      ) : (
        <div className="copper-board-text-body">
          {card.text ? (
            <MarkdownBlock
              className="copper-board-markdown"
              source={card.text}
              vaultId={vaultId}
              path={boardPath}
              onOpenPath={openFile}
            />
          ) : (
            <span className="copper-board-placeholder">
              Double-click to write
            </span>
          )}
        </div>
      )}
    </CardFrame>
  );
}

function fileName(path: string) {
  return path.split("/").at(-1) ?? path;
}

function NotePreview({ path }: { path: string }) {
  const { vaultId, openFile } = useBoardActions();
  const query = useQuery({
    queryKey: ["file", vaultId, path],
    queryFn: () => copper.files.read(vaultId, path),
  });
  if (query.isError)
    return <span className="copper-board-placeholder">File not found</span>;
  const body = withoutFrontmatter(query.data?.[0] ?? "").trim();
  return (
    <div className="copper-board-file-preview">
      <MarkdownBlock
        className="copper-board-markdown"
        source={body.slice(0, 1200)}
        vaultId={vaultId}
        path={path}
        onOpenPath={openFile}
      />
    </div>
  );
}

function ImagePreview({ path }: { path: string }) {
  const { vaultId } = useBoardActions();
  const [url, setUrl] = useState<string>();
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let timer: number | undefined;
    const stop = subscribeToVaultFs((event) => {
      const paths = "path" in event ? [event.path] : [event.from, event.to];
      if (!paths.includes(path)) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(
        () => setVersion((current) => current + 1),
        IMAGE_RELOAD_DELAY_MS,
      );
    });
    return () => {
      window.clearTimeout(timer);
      stop();
    };
  }, [path]);
  // `version` reads the file again after it changed, went away or came back.
  // biome-ignore lint/correctness/useExhaustiveDependencies: see above
  useEffect(() => {
    let disposed = false;
    let objectUrl: string | undefined;
    void loadVaultImage(vaultId, path)
      .then((image) => {
        if (disposed) return URL.revokeObjectURL(image.url);
        objectUrl = image.url;
        setUrl(image.url);
        setFailed(false);
      })
      .catch(() => !disposed && setFailed(true));
    return () => {
      disposed = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [path, vaultId, version]);
  if (failed)
    return <span className="copper-board-placeholder">Image not found</span>;
  return url ? (
    <img className="copper-board-image" src={url} alt={fileName(path)} />
  ) : null;
}

const IMAGE = /\.(png|jpe?g|gif|webp|bmp)$/i;

export function FileCard({ data, selected }: NodeProps<BoardNode>) {
  const card = data.card as FileNode;
  const { openFile } = useBoardActions();
  const path = card.file ?? "";
  const image = IMAGE.test(path);
  const pdf = /\.pdf$/i.test(path);
  const markdown = /\.(md|markdown)$/i.test(path);
  const Icon = image ? ImageIcon : pdf ? BookOpen : FileText;
  return (
    <CardFrame
      selected={selected}
      color={card.color}
      className={`copper-board-file${image ? " copper-board-file-image" : ""}`}
      onDoubleClick={() => openFile(path)}
    >
      <div className="copper-board-file-title" title={path}>
        <Icon size={13} aria-hidden="true" />
        <span>{fileName(path).replace(/\.(md|markdown)$/i, "")}</span>
      </div>
      {image ? <ImagePreview path={path} /> : null}
      {markdown ? <NotePreview path={path} /> : null}
      {pdf ? (
        <span className="copper-board-placeholder">
          PDF · double-click to open
        </span>
      ) : null}
    </CardFrame>
  );
}

export function LinkCard({ data, selected }: NodeProps<BoardNode>) {
  const card = data.card as LinkNode;
  const { openLink } = useBoardActions();
  let host = card.url;
  try {
    host = new URL(card.url).host;
  } catch {
    // Show the raw value when it is not a full URL.
  }
  return (
    <CardFrame
      selected={selected}
      color={card.color}
      className="copper-board-link"
      onDoubleClick={() => openLink(card.url)}
    >
      <div className="copper-board-file-title">
        <Globe size={13} aria-hidden="true" />
        <span>{host}</span>
      </div>
      <span className="copper-board-link-url">{card.url}</span>
    </CardFrame>
  );
}

export function GroupCard({ id, data, selected }: NodeProps<BoardNode>) {
  const card = data.card as GroupNode;
  const actions = useBoardActions();
  const { updateCard, readOnly, focusItem } = actions;
  const label = useLiveText(card.label ?? "", (value, live) =>
    updateCard(id, { label: value || undefined }, live),
  );
  useEditRequest(actions, id, label.start);
  return (
    <CardFrame
      selected={selected}
      color={card.color}
      className="copper-board-group"
      minWidth={120}
      minHeight={80}
    >
      {label.editing ? (
        <input
          className="copper-board-group-field nodrag"
          aria-label="Group label"
          autoFocus
          value={label.draft}
          onChange={(event) => label.change(event.target.value)}
          onBlur={label.commit}
          onKeyDown={(event) => {
            if (event.key === "Enter") label.commit();
            if (event.key === "Escape") label.cancel();
            if (event.key === "Enter" || event.key === "Escape") focusItem(id);
            event.stopPropagation();
          }}
        />
      ) : (
        <button
          type="button"
          className="copper-board-group-label"
          onDoubleClick={() => !readOnly && label.start()}
        >
          {card.label || "Group"}
        </button>
      )}
    </CardFrame>
  );
}

export function UnknownCard({ data, selected }: NodeProps<BoardNode>) {
  return (
    <CardFrame selected={selected} className="copper-board-unknown">
      <span className="copper-board-placeholder">
        Unsupported “{data.card.type}” card (kept as is)
      </span>
    </CardFrame>
  );
}

export const boardNodeTypes = {
  text: TextCard,
  file: FileCard,
  link: LinkCard,
  group: GroupCard,
  unknown: UnknownCard,
};

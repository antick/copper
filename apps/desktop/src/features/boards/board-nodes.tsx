import { useQuery } from "@tanstack/react-query";
import {
  Handle,
  type NodeProps,
  NodeResizer,
  Position,
  useReactFlow,
} from "@xyflow/react";
import { BookOpen, FileText, Globe, Image as ImageIcon } from "lucide-react";
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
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
import { loadVaultImage } from "@/features/editor/load-vault-image";
import { copper } from "@/lib/copper";

export interface BoardActions {
  vaultId: string;
  readOnly: boolean;
  /** Replaces a card's fields and records an undo step. */
  updateCard: (id: string, fields: Record<string, unknown>) => void;
  openFile: (path: string) => void;
  openLink: (url: string) => void;
}

export const BoardActionsContext = createContext<BoardActions | null>(null);

function useBoardActions(): BoardActions {
  const actions = useContext(BoardActionsContext);
  if (!actions) throw new Error("Board cards need BoardActionsContext");
  return actions;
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
  const { updateCard, readOnly } = useBoardActions();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(card.text ?? "");
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!editing) setDraft(card.text ?? "");
  }, [card.text, editing]);
  useEffect(() => {
    if (editing) field.current?.focus();
  }, [editing]);
  function commit() {
    setEditing(false);
    if (draft !== card.text) updateCard(id, { text: draft });
  }
  return (
    <CardFrame
      selected={selected}
      color={card.color}
      className={shapeClass(card.copperShape)}
      onDoubleClick={() => !readOnly && setEditing(true)}
    >
      {editing ? (
        <textarea
          ref={field}
          className="copper-board-text-field nodrag nowheel"
          aria-label="Card text"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              setDraft(card.text ?? "");
              setEditing(false);
            } else if (
              event.key === "Enter" &&
              (event.metaKey || event.ctrlKey)
            ) {
              commit();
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
  const { vaultId } = useBoardActions();
  const query = useQuery({
    queryKey: ["file", vaultId, path],
    queryFn: () => copper.files.read(vaultId, path),
  });
  if (query.isError)
    return <span className="copper-board-placeholder">File not found</span>;
  const body = (query.data?.[0] ?? "")
    .replace(/^---\n[\s\S]*?\n---\n?/, "")
    .trim();
  return (
    <div className="copper-board-file-preview">
      <MarkdownBlock
        className="copper-board-markdown"
        source={body.slice(0, 1200)}
      />
    </div>
  );
}

function ImagePreview({ path }: { path: string }) {
  const { vaultId } = useBoardActions();
  const [url, setUrl] = useState<string>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let disposed = false;
    let objectUrl: string | undefined;
    void loadVaultImage(vaultId, path)
      .then((image) => {
        if (disposed) return URL.revokeObjectURL(image.url);
        objectUrl = image.url;
        setUrl(image.url);
      })
      .catch(() => !disposed && setFailed(true));
    return () => {
      disposed = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [path, vaultId]);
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
  const { updateCard, readOnly } = useBoardActions();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(card.label ?? "");
  useEffect(() => {
    if (!editing) setDraft(card.label ?? "");
  }, [card.label, editing]);
  function commit() {
    setEditing(false);
    if (draft !== (card.label ?? ""))
      updateCard(id, { label: draft || undefined });
  }
  return (
    <CardFrame
      selected={selected}
      color={card.color}
      className="copper-board-group"
      minWidth={120}
      minHeight={80}
    >
      {editing ? (
        <input
          className="copper-board-group-field nodrag"
          aria-label="Group label"
          autoFocus
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Enter") commit();
            if (event.key === "Escape") setEditing(false);
            event.stopPropagation();
          }}
        />
      ) : (
        <button
          type="button"
          className="copper-board-group-label"
          onDoubleClick={() => !readOnly && setEditing(true)}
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

/** Used by the view to center new cards. */
export function useViewportCenter() {
  const flow = useReactFlow();
  return (element: HTMLElement | null) => {
    const rect = element?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return flow.screenToFlowPosition({
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    });
  };
}

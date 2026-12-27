import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import {
  Background,
  type Connection,
  ConnectionMode,
  Controls,
  type EdgeChangeset,
  MiniMap,
  type NodeChangeset,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  ViewportPortal,
} from "@xyflow/react";
import { LockBar } from "@/features/locks/lock-bar";
import { useLock } from "@/features/locks/locks";
import "@xyflow/react/dist/style.css";
import {
  Circle,
  CopyPlus,
  Diamond,
  Eraser,
  FilePlus,
  Frame,
  ImageDown,
  Link as LinkIcon,
  Magnet,
  MousePointer2,
  Pencil,
  Redo2,
  Square,
  StickyNote,
  Trash2,
  Type,
  Undo2,
} from "lucide-react";
import {
  memo,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
} from "react";
import { showNotice } from "@/components/shell/notice";
import { IconButton } from "@/components/ui/icon-button";
import { Tooltip } from "@/components/ui/tooltip";
import { childPlace, siblingPlace } from "@/features/boards/board-branch";
import {
  boundsOf,
  cloneCards,
  copyCards,
  readCards,
} from "@/features/boards/board-clipboard";
import { boardEdgeTypes } from "@/features/boards/board-edge";
import {
  type BoardEdge,
  type BoardNode,
  cardsInside,
  edgeMarkers,
  toCanvasDocument,
  toFlowEdges,
  toFlowNodes,
} from "@/features/boards/board-flow";
import { alignBox, type Box, type Guide } from "@/features/boards/board-guides";
import {
  BOARD_ITEM_EVENT,
  takeBoardItem,
} from "@/features/boards/board-item-requests";
import {
  type BoardActions,
  BoardActionsContext,
  boardNodeTypes,
} from "@/features/boards/board-nodes";
import { boardPicture, pictureArea } from "@/features/boards/board-picture";
import { FilePickerDialog } from "@/features/boards/file-picker-dialog";
import {
  type CanvasDocument,
  type CanvasNode,
  CanvasParseError,
  type CopperShape,
  colorValue,
  type FileNode,
  type LinkNode,
  newId,
  PRESET_COLORS,
  parseCanvas,
  type Stroke,
  serializeCanvas,
} from "@/features/boards/json-canvas";
import { hitsStroke, strokePath } from "@/features/boards/strokes";
import { useDocumentTheme } from "@/features/boards/use-document-theme";
import {
  type DrawingSaveState,
  useDrawingFile,
} from "@/features/boards/use-drawing-file";
import { UnavailableDocumentDraft } from "@/features/editor/unavailable-document-draft";
import { useFileNameDialog } from "@/features/file-tree/file-name-dialog";
import { useVaultTree } from "@/features/file-tree/queries";
import {
  collectSupportedFilePaths,
  withoutHiddenFolders,
} from "@/features/file-tree/types";
import { useSettings } from "@/features/settings/settings-provider";
import { downloadBlob } from "@/lib/download";
import { fileStem } from "@/lib/paths";
import { safeExternalUrl } from "@/lib/safe-url";

import "./board.css";

type Tool = "select" | "pen" | "eraser";

const SNAP_KEY = "copper:board-snap";
const SNAP_GRID: [number, number] = [12, 12];
/** Distance on screen at which a card jumps into line with another one. */
const SNAP_WITHIN = 7;

const boxOf = (node: BoardNode): Box => ({
  ...node.position,
  width: node.measured?.width ?? node.width ?? 0,
  height: node.measured?.height ?? node.height ?? 0,
});
const isWriting = (target: EventTarget) =>
  target instanceof Element &&
  target.closest("input, textarea, [contenteditable]") !== null;

const CARD_SIZES: Record<string, { width: number; height: number }> = {
  text: { width: 240, height: 120 },
  sticky: { width: 200, height: 200 },
  shape: { width: 180, height: 110 },
  note: { width: 300, height: 220 },
  image: { width: 320, height: 240 },
  pdf: { width: 260, height: 90 },
  link: { width: 280, height: 90 },
  group: { width: 480, height: 320 },
};

const SAVE_LABELS: Record<DrawingSaveState, string> = {
  saved: "Saved",
  pending: "Unsaved changes",
  saving: "Saving…",
  conflict: "Changed on disk",
  error: "Couldn’t save",
};

/** Outlining a stroke is costly, so only a stroke that changed is redrawn. */
const StrokeShape = memo(function StrokeShape({ stroke }: { stroke: Stroke }) {
  return (
    <path
      d={strokePath(stroke)}
      fill={colorValue(stroke.color) ?? "var(--board-ink)"}
    />
  );
});

export function BoardView({
  vaultId,
  path,
  onOpenFile,
}: {
  vaultId: string;
  path: string;
  onOpenFile?: (path: string) => void;
}) {
  const file = useDrawingFile(vaultId, path);
  const parsed = useMemo(() => {
    if (file.contents === undefined) return null;
    try {
      return { document: parseCanvas(file.contents) };
    } catch (cause) {
      return {
        error:
          cause instanceof CanvasParseError
            ? cause.message
            : "The board could not be read.",
      };
    }
  }, [file.contents]);

  if (file.loading) {
    return (
      <div className="copper-image-state" role="status">
        Opening board…
      </div>
    );
  }
  if (file.orphan !== undefined) {
    return (
      <UnavailableDocumentDraft
        contents={file.orphan}
        message={
          file.loadError instanceof Error ? file.loadError.message : undefined
        }
        onDiscard={file.discardOrphan}
      />
    );
  }
  if (file.loadError || !parsed || "error" in parsed) {
    return (
      <div className="copper-image-state" role="alert">
        <strong>Couldn’t open {path.split("/").at(-1)}</strong>
        <span>
          {parsed && "error" in parsed
            ? parsed.error
            : file.loadError instanceof Error
              ? file.loadError.message
              : "The board could not be read."}
        </span>
        <span>The file was not changed.</span>
      </div>
    );
  }
  return (
    <ReactFlowProvider key={file.generation}>
      <BoardCanvas
        vaultId={vaultId}
        path={path}
        initial={parsed.document}
        onChange={file.change}
        saveState={file.state}
        saveError={file.error}
        onReload={() => void file.reload()}
        onKeepMine={() => void file.keepMine()}
        onOpenFile={onOpenFile}
      />
    </ReactFlowProvider>
  );
}

function BoardCanvas({
  vaultId,
  path,
  initial,
  onChange,
  saveState,
  saveError,
  onReload,
  onKeepMine,
  onOpenFile,
}: {
  vaultId: string;
  path: string;
  initial: CanvasDocument;
  onChange: (contents: string) => void;
  saveState: DrawingSaveState;
  saveError: string | null;
  onReload: () => void;
  onKeepMine: () => void;
  onOpenFile?: (path: string) => void;
}) {
  const flow = useReactFlow<BoardNode, BoardEdge>();
  const theme = useDocumentTheme();
  const frame = useRef<HTMLDivElement>(null);
  const base = useRef(initial);
  const [nodes, setNodesState] = useState(() => toFlowNodes(initial));
  const [edges, setEdgesState] = useState(() => toFlowEdges(initial));
  const [strokes, setStrokesState] = useState<Stroke[]>(
    () => initial.copperStrokes ?? [],
  );
  const nodesRef = useRef(nodes);
  const edgesRef = useRef(edges);
  const strokesRef = useRef(strokes);
  /** The board at the last undo step. */
  const saved = useRef(serializeCanvas(initial));
  /** The board last handed over for saving. */
  const sent = useRef(saved.current);
  const past = useRef<string[]>([]);
  const future = useRef<string[]>([]);
  const [historySize, setHistorySize] = useState({ past: 0, future: 0 });
  const [tool, setTool] = useState<Tool>("select");
  const [penColor, setPenColor] = useState<string | undefined>(undefined);
  const [drawing, setDrawing] = useState<Stroke | null>(null);
  const erased = useRef(false);
  /** Where a moving group and the cards in it started, by group. */
  const groupMoves = useRef(
    new Map<
      string,
      {
        start: { x: number; y: number };
        members: Map<string, { x: number; y: number }>;
      }
    >(),
  );
  const [picking, setPicking] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const { requestName, nameDialog } = useFileNameDialog();
  const tree = useVaultTree(vaultId);
  const { hiddenFolders } = useSettings();
  const filePaths = useMemo(
    () =>
      collectSupportedFilePaths(
        tree.data && withoutHiddenFolders(tree.data, hiddenFolders ?? []),
      ),
    [tree.data, hiddenFolders],
  );
  const locked = useLock(vaultId, path) !== undefined;
  const readOnly = locked || saveState === "conflict";
  const [snap, setSnap] = useState(
    () => localStorage.getItem(SNAP_KEY) !== "off",
  );
  const [guides, setGuides] = useState<Guide[]>([]);
  /** A pointer moves cards. The arrow keys must not stick to other cards. */
  const dragging = useRef(false);
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const [drawingPicture, setDrawingPicture] = useState(false);

  const setNodes = useCallback((next: BoardNode[]) => {
    nodesRef.current = next;
    setNodesState(next);
  }, []);
  const setEdges = useCallback((next: BoardEdge[]) => {
    edgesRef.current = next;
    setEdgesState(next);
  }, []);
  const setStrokes = useCallback((next: Stroke[]) => {
    strokesRef.current = next;
    setStrokesState(next);
  }, []);

  /** Saves the current board without an undo step. */
  const send = useCallback(() => {
    const text = serializeCanvas({
      ...toCanvasDocument(base.current, nodesRef.current, edgesRef.current),
      copperStrokes: strokesRef.current,
    });
    if (text !== sent.current) {
      sent.current = text;
      onChange(text);
    }
    return text;
  }, [onChange]);

  /** Saves the current board and records an undo step. */
  const commit = useCallback(() => {
    const text = send();
    if (text === saved.current) return;
    past.current.push(saved.current);
    if (past.current.length > 200) past.current.shift();
    future.current = [];
    saved.current = text;
    setHistorySize({ past: past.current.length, future: 0 });
  }, [send]);

  const restore = useCallback(
    (text: string) => {
      const document = parseCanvas(text);
      base.current = document;
      setNodes(toFlowNodes(document));
      setEdges(toFlowEdges(document));
      setStrokes(document.copperStrokes ?? []);
      saved.current = text;
      sent.current = text;
      setHistorySize({
        past: past.current.length,
        future: future.current.length,
      });
      onChange(text);
    },
    [onChange, setEdges, setNodes, setStrokes],
  );

  const undo = useCallback(() => {
    const previous = past.current.pop();
    if (previous === undefined) return;
    future.current.push(saved.current);
    restore(previous);
  }, [restore]);

  const redo = useCallback(() => {
    const next = future.current.pop();
    if (next === undefined) return;
    past.current.push(saved.current);
    restore(next);
  }, [restore]);

  const onNodesChange = useCallback(
    (changes: NodeChangeset<BoardNode>) => {
      const before = nodesRef.current;
      const list = changes.toArray();
      // Drags and arrow keys say whether they go on. A resize does not, and
      // must leave the cards in a group where they are.
      const moves = list.filter(
        (change) =>
          change.type === "position" && typeof change.dragging === "boolean",
      ) as Extract<(typeof list)[number], { type: "position" }>[];
      const moving = new Set(moves.map((change) => change.id));
      let next = changes.applyTo(before);
      if (dragging.current && moves.length) {
        const carried = new Set(
          next
            .filter(({ id, type }) => type === "group" && moving.has(id))
            .flatMap((group) =>
              groupMoves.current.has(group.id)
                ? [...(groupMoves.current.get(group.id)?.members.keys() ?? [])]
                : cardsInside(group, before),
            ),
        );
        const found = alignBox(
          boundsOf(next.filter(({ id }) => moving.has(id)).map(boxOf)),
          next
            .filter(({ id }) => !moving.has(id) && !carried.has(id))
            .map(boxOf),
          snap ? SNAP_WITHIN / flow.getZoom() : 0.5,
        );
        if (snap && (found.x || found.y))
          next = next.map((node) =>
            moving.has(node.id)
              ? {
                  ...node,
                  position: {
                    x: node.position.x + found.x,
                    y: node.position.y + found.y,
                  },
                }
              : node,
          );
        setGuides(moves.some((move) => move.dragging) ? found.guides : []);
      }
      for (const { id, dragging } of moves) {
        const group = before.find((node) => node.id === id);
        if (group?.type !== "group") continue;
        let move = groupMoves.current.get(id);
        if (!move) {
          const inside = new Set(cardsInside(group, before));
          move = {
            start: group.position,
            members: new Map(
              before
                .filter((node) => inside.has(node.id))
                .map((node) => [node.id, node.position]),
            ),
          };
          groupMoves.current.set(id, move);
        }
        const { start, members } = move;
        const now = next.find((node) => node.id === id)?.position ?? start;
        next = next.map((node) => {
          const origin = members.get(node.id);
          // Selected cards already move on their own.
          return origin && !moving.has(node.id)
            ? {
                ...node,
                position: {
                  x: origin.x + now.x - start.x,
                  y: origin.y + now.y - start.y,
                },
              }
            : node;
        });
        if (!dragging) groupMoves.current.delete(id);
      }
      setNodes(next);
      const finished = list.some(
        (change) =>
          (change.type === "position" && change.dragging === false) ||
          (change.type === "dimensions" && change.resizing === false),
      );
      if (finished) commit();
    },
    [commit, flow, setNodes, snap],
  );

  const onEdgesChange = useCallback(
    (changes: EdgeChangeset<BoardEdge>) =>
      setEdges(changes.applyTo(edgesRef.current)),
    [setEdges],
  );

  /** Removes cards with their arrows, and single arrows, as one undo step. */
  const removeItems = (
    cards: ReadonlySet<string>,
    arrows: ReadonlySet<string>,
  ) => {
    setNodes(nodesRef.current.filter((node) => !cards.has(node.id)));
    setEdges(
      edgesRef.current.filter(
        (edge) =>
          !arrows.has(edge.id) &&
          !cards.has(edge.source) &&
          !cards.has(edge.target),
      ),
    );
    commit();
  };

  const onConnect = useCallback(
    (connection: Connection) => {
      if (!connection.source || !connection.target) return;
      const id = newId();
      setEdges([
        ...edgesRef.current,
        {
          id,
          type: "board",
          source: connection.source,
          target: connection.target,
          sourceHandle: connection.sourceHandle,
          targetHandle: connection.targetHandle,
          ...edgeMarkers({
            id,
            fromNode: connection.source,
            toNode: connection.target,
          }),
          data: {
            edge: {
              id,
              fromNode: connection.source,
              toNode: connection.target,
              toEnd: "arrow",
            },
          },
        },
      ]);
      commit();
    },
    [commit, setEdges],
  );

  /** Adds cards and arrows as one undo step and selects the cards. */
  const insert = useCallback(
    (cards: Pick<CanvasDocument, "nodes" | "edges">) => {
      setNodes([
        ...nodesRef.current.map((node) => ({ ...node, selected: false })),
        ...toFlowNodes(cards).map((node) => ({ ...node, selected: true })),
      ]);
      setEdges([
        ...edgesRef.current.map((edge) => ({ ...edge, selected: false })),
        ...toFlowEdges(cards),
      ]);
      commit();
    },
    [commit, setEdges, setNodes],
  );

  const viewportCenter = useCallback(() => {
    const rect = frame.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return flow.screenToFlowPosition({
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    });
  }, [flow]);

  const addCard = useCallback(
    (
      card: Omit<CanvasNode, "id" | "x" | "y">,
      at?: { x: number; y: number },
    ) => {
      const center = at ?? viewportCenter();
      const { width, height } = card as { width: number; height: number };
      const node = {
        ...card,
        id: newId(),
        x: Math.round(center.x - width / 2),
        y: Math.round(center.y - height / 2),
      } as CanvasNode;
      const [flowNode] = toFlowNodes({ nodes: [node], edges: [] });
      if (!flowNode) return;
      setNodes([
        ...nodesRef.current.map((existing) => ({
          ...existing,
          selected: false,
        })),
        { ...flowNode, selected: true },
      ]);
      commit();
      return node.id;
    },
    [commit, setNodes, viewportCenter],
  );

  const addText = (shape?: CopperShape) => {
    const size =
      shape === "sticky"
        ? CARD_SIZES.sticky
        : shape
          ? CARD_SIZES.shape
          : CARD_SIZES.text;
    const id = addCard({
      type: "text",
      text: "",
      ...size,
      ...(shape ? { copperShape: shape } : {}),
      ...(shape === "sticky" ? { color: "3" } : {}),
    } as Omit<CanvasNode, "id" | "x" | "y">);
    if (id) setEditing(id);
  };

  const addFile = (file: string) => {
    setPicking(false);
    const size = /\.(png|jpe?g|gif|webp|bmp)$/i.test(file)
      ? CARD_SIZES.image
      : /\.pdf$/i.test(file)
        ? CARD_SIZES.pdf
        : CARD_SIZES.note;
    addCard({ type: "file", file, ...size } as Omit<
      CanvasNode,
      "id" | "x" | "y"
    >);
  };

  const addLink = () => {
    requestName({
      title: "Add a link",
      description: "Web links open in your browser.",
      label: "Address",
      submitLabel: "Add link",
      onSubmit: async (value) => {
        const url = safeExternalUrl(value.trim());
        if (!url)
          throw new Error(
            "Enter an address that starts with http:// or https://.",
          );
        addCard({ type: "link", url, ...CARD_SIZES.link } as Omit<
          CanvasNode,
          "id" | "x" | "y"
        >);
      },
    });
  };

  const addGroup = () => {
    const selected = nodesRef.current.filter((node) => node.selected);
    if (selected.length === 0) {
      addCard({ type: "group", label: "Group", ...CARD_SIZES.group } as Omit<
        CanvasNode,
        "id" | "x" | "y"
      >);
      return;
    }
    const pad = 40;
    const left = Math.min(...selected.map((node) => node.position.x)) - pad;
    const top = Math.min(...selected.map((node) => node.position.y)) - pad - 20;
    const right =
      Math.max(
        ...selected.map(
          (node) => node.position.x + (node.measured?.width ?? node.width ?? 0),
        ),
      ) + pad;
    const bottom =
      Math.max(
        ...selected.map(
          (node) =>
            node.position.y + (node.measured?.height ?? node.height ?? 0),
        ),
      ) + pad;
    addCard(
      {
        type: "group",
        label: "Group",
        width: right - left,
        height: bottom - top,
      } as Omit<CanvasNode, "id" | "x" | "y">,
      { x: left + (right - left) / 2, y: top + (bottom - top) / 2 },
    );
  };

  const recolor = (color: string | undefined) => {
    if (tool === "pen") {
      setPenColor(color);
      return;
    }
    const withColor = <T extends { color?: string }>(item: T): T => {
      const next = { ...item };
      if (color) next.color = color;
      else delete next.color;
      return next;
    };
    setNodes(
      nodesRef.current.map((node) =>
        node.selected
          ? { ...node, data: { card: withColor(node.data.card) } }
          : node,
      ),
    );
    setEdges(
      edgesRef.current.map((edge) =>
        edge.selected && edge.data
          ? (() => {
              const next = withColor(edge.data.edge);
              return { ...edge, ...edgeMarkers(next), data: { edge: next } };
            })()
          : edge,
      ),
    );
    commit();
  };

  const deleteSelected = () => {
    const selected = (items: { id: string; selected?: boolean }[]) =>
      new Set(items.filter((item) => item.selected).map((item) => item.id));
    removeItems(selected(nodesRef.current), selected(edgesRef.current));
  };

  /** Selected cards, with the ones in selected groups. */
  const chosenCards = () => {
    const selected = nodesRef.current.filter((node) => node.selected);
    return new Set([
      ...selected.map(({ id }) => id),
      ...selected
        .filter(({ type }) => type === "group")
        .flatMap((group) => cardsInside(group, nodesRef.current)),
    ]);
  };
  const copied = () =>
    copyCards(
      toCanvasDocument(base.current, nodesRef.current, edgesRef.current),
      chosenCards(),
    );

  const duplicate = () => {
    const cards = readCards(copied() ?? "");
    if (cards) insert(cloneCards(cards, { x: 24, y: 24 }));
  };

  /** Menus and dialogs of the board send their events here too. */
  const isElsewhere = (target: EventTarget) =>
    !frame.current?.contains(target as Node);

  function onCopy(event: React.ClipboardEvent, cut = false) {
    if (isElsewhere(event.target)) return;
    if (isWriting(event.target) || (cut && readOnly)) return;
    // Marked words in a card are what the user wants.
    if (window.getSelection()?.toString()) return;
    const text = copied();
    if (!text) return;
    event.preventDefault();
    event.clipboardData.setData("text/plain", text);
    if (cut) removeItems(chosenCards(), new Set());
  }

  function onPaste(event: React.ClipboardEvent) {
    if (isElsewhere(event.target)) return;
    if (isWriting(event.target) || readOnly) return;
    const text = event.clipboardData.getData("text/plain");
    if (!text.trim()) return;
    event.preventDefault();
    const at = pointer.current
      ? flow.screenToFlowPosition(pointer.current)
      : viewportCenter();
    const cards = readCards(text);
    if (!cards) {
      addCard(
        { type: "text", text: text.trim(), ...CARD_SIZES.text } as Omit<
          CanvasNode,
          "id" | "x" | "y"
        >,
        at,
      );
      return;
    }
    const { x, y, width, height } = boundsOf(cards.nodes);
    insert(
      cloneCards(cards, {
        x: at.x - x - width / 2,
        y: at.y - y - height / 2,
      }),
    );
  }

  /** Adds a card to write on: below another one's parent, or as its child. */
  const addBranch = (from: BoardNode, kind: "child" | "sibling") => {
    const parent =
      kind === "child"
        ? from.id
        : edgesRef.current.find((edge) => edge.target === from.id)?.source;
    const others = nodesRef.current
      .filter(({ type }) => type !== "group")
      .map(boxOf);
    const id = newId();
    const place = (kind === "child" ? childPlace : siblingPlace)(
      boxOf(from),
      others,
    );
    insert({
      nodes: [
        {
          ...place,
          id,
          type: "text",
          text: "",
          x: Math.round(place.x),
          y: Math.round(place.y),
        },
      ],
      edges: parent
        ? [
            {
              id: newId(),
              fromNode: parent,
              toNode: id,
              fromSide: "right",
              toSide: "left",
              toEnd: "none",
            },
          ]
        : [],
    });
    setEditing(id);
  };

  const takePicture = async (how: "copy" | "png" | "svg") => {
    const area = pictureArea(nodesRef.current.map(boxOf), strokesRef.current);
    if (!area || !frame.current) {
      showNotice({ text: "There is nothing on this board yet." });
      return;
    }
    // Frames around selected cards are not part of the picture.
    const before = nodesRef.current;
    setDrawingPicture(true);
    setNodes(before.map((node) => ({ ...node, selected: false })));
    try {
      await new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      );
      const blob = await boardPicture(
        frame.current,
        area,
        how === "svg" ? "svg" : "png",
      );
      if (how === "copy") {
        await navigator.clipboard.write([
          new ClipboardItem({ "image/png": blob }),
        ]);
        showNotice({ text: "Board copied as a picture." });
      } else downloadBlob(`${fileStem(path)}.${how}`, blob);
    } catch (cause) {
      showNotice({
        text: `Couldn’t make the picture: ${cause instanceof Error ? cause.message : String(cause)}`,
      });
    } finally {
      const selected = new Set(
        before.filter((node) => node.selected).map(({ id }) => id),
      );
      setNodes(
        nodesRef.current.map((node) =>
          selected.has(node.id) ? { ...node, selected: true } : node,
        ),
      );
      setDrawingPicture(false);
    }
  };

  // Vault search and links can ask for a card.
  const showItem = useEffectEvent(() => {
    const id = takeBoardItem(vaultId, path);
    if (!id) return;
    const edge = edgesRef.current.find((item) => item.id === id);
    const ids = edge ? [edge.source, edge.target] : [id];
    if (!nodesRef.current.some((node) => ids.includes(node.id))) return;
    setNodes(
      nodesRef.current.map((node) => ({
        ...node,
        selected: ids.includes(node.id),
      })),
    );
    void flow.fitView({
      nodes: ids.map((node) => ({ id: node })),
      maxZoom: 1,
      padding: 0.6,
    });
  });
  useEffect(() => {
    // The first view of the whole board comes before this.
    const timer = window.setTimeout(() => showItem(), 80);
    const show = () => showItem();
    window.addEventListener(BOARD_ITEM_EVENT, show);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(BOARD_ITEM_EVENT, show);
    };
  }, []);

  const actions = useMemo<
    BoardActions & {
      updateEdgeLabel: (id: string, label: string, live?: boolean) => void;
    }
  >(
    () => ({
      vaultId,
      boardPath: path,
      readOnly,
      updateCard: (id, fields, live) => {
        setNodes(
          nodesRef.current.map((node) => {
            if (node.id !== id) return node;
            const card = { ...node.data.card } as Record<string, unknown>;
            for (const [key, value] of Object.entries(fields)) {
              if (value === undefined) delete card[key];
              else card[key] = value;
            }
            return { ...node, data: { card: card as CanvasNode } };
          }),
        );
        if (live) send();
        else commit();
      },
      updateEdgeLabel: (id, label, live) => {
        setEdges(
          edgesRef.current.map((edge) =>
            edge.id === id ? { ...edge, label } : edge,
          ),
        );
        if (live) send();
        else commit();
      },
      openFile: (file) => onOpenFile?.(file),
      openLink: (url) => void window.copperDesktop?.openExternal?.(url),
      editing,
      onEditing: () => setEditing(null),
      focusItem: (id) =>
        frame.current
          ?.querySelector<HTMLElement | SVGElement>(
            `:is(.react-flow__node, .react-flow__edge)[data-id="${CSS.escape(id)}"]`,
          )
          ?.focus(),
    }),
    [
      editing,
      commit,
      onOpenFile,
      path,
      readOnly,
      send,
      setEdges,
      setNodes,
      vaultId,
    ],
  );

  function boardPoint(event: ReactPointerEvent) {
    return flow.screenToFlowPosition({ x: event.clientX, y: event.clientY });
  }

  function onInkDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || readOnly) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const point = boardPoint(event);
    if (tool === "pen") {
      const pressure = event.pointerType === "pen" ? event.pressure : 0.5;
      setDrawing({
        id: newId(),
        size: 4,
        ...(penColor ? { color: penColor } : {}),
        points: [[point.x, point.y, pressure]],
      });
    } else {
      erased.current = false;
      eraseAt(point.x, point.y);
    }
  }

  function eraseAt(x: number, y: number) {
    const remaining = strokesRef.current.filter(
      (stroke) => !hitsStroke(stroke, x, y),
    );
    if (remaining.length !== strokesRef.current.length) {
      erased.current = true;
      setStrokes(remaining);
    }
  }

  function onInkMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (!(event.buttons & 1)) return;
    const point = boardPoint(event);
    if (tool === "eraser") return eraseAt(point.x, point.y);
    if (!drawing) return;
    const pressure = event.pointerType === "pen" ? event.pressure : 0.5;
    setDrawing({
      ...drawing,
      points: [...drawing.points, [point.x, point.y, pressure]],
    });
  }

  function onInkUp() {
    if (tool === "pen" && drawing) {
      setStrokes([...strokesRef.current, drawing]);
      setDrawing(null);
      commit();
    } else if (tool === "eraser" && erased.current) {
      commit();
    }
  }

  /** The system took the pointer away. What was erased so far is kept. */
  function onInkCancel() {
    setDrawing(null);
    if (tool === "eraser" && erased.current) commit();
  }

  /** Does what a double-click does: writes on an item, or opens its file. */
  const activate = (id: string) => {
    const card = nodesRef.current.find((node) => node.id === id)?.data.card;
    if (card?.type === "file") actions.openFile((card as FileNode).file);
    else if (card?.type === "link") actions.openLink((card as LinkNode).url);
    else if (!readOnly) setEditing(id);
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    const target = event.target as HTMLElement;
    if (isElsewhere(target)) return;
    if (target.closest("input, textarea")) return;
    // Enter on a link in a card follows that link.
    if (event.key === "Enter" && target.closest("a[href]")) return;
    const item = target.closest<HTMLElement>(
      ".react-flow__node, .react-flow__edge",
    );
    const mod = event.metaKey || event.ctrlKey;
    const branch =
      event.key === "Tab" && !event.shiftKey
        ? "child"
        : event.key === "Enter" && event.shiftKey
          ? "sibling"
          : null;
    if (branch && !mod && !event.altKey && !readOnly) {
      const selected = nodesRef.current.filter((node) => node.selected);
      const [card] = selected;
      // Without a card the Tab key goes to the next control as usual.
      if (
        selected.length === 1 &&
        card.type !== "group" &&
        !target.closest(".copper-board-toolbar, .react-flow__controls")
      ) {
        event.preventDefault();
        addBranch(card, branch);
        return;
      }
    }
    if (event.key === "Enter" && item?.dataset.id) {
      event.preventDefault();
      activate(item.dataset.id);
      return;
    }
    if (mod && event.key.toLowerCase() === "d" && !event.shiftKey) {
      event.preventDefault();
      if (!readOnly) duplicate();
    } else if (mod && event.key.toLowerCase() === "z") {
      event.preventDefault();
      if (readOnly) return;
      if (event.shiftKey) redo();
      else undo();
    } else if (mod && event.key.toLowerCase() === "y") {
      event.preventDefault();
      if (!readOnly) redo();
    } else if (!mod && event.key === "Escape") {
      setTool("select");
    }
  };

  const toolButton = (id: Tool, label: string, icon: React.ReactNode) => (
    <Tooltip content={label} side="bottom">
      <IconButton
        label={label}
        aria-pressed={tool === id}
        className={tool === id ? "copper-board-tool-active" : undefined}
        onClick={() => setTool(id)}
      >
        {icon}
      </IconButton>
    </Tooltip>
  );
  const action = (
    label: string,
    icon: React.ReactNode,
    run: () => void,
    disabled = false,
  ) => (
    <Tooltip content={label} side="bottom">
      <IconButton label={label} disabled={disabled || readOnly} onClick={run}>
        {icon}
      </IconButton>
    </Tooltip>
  );
  const hasSelection =
    nodes.some((node) => node.selected) || edges.some((edge) => edge.selected);

  return (
    <BoardActionsContext.Provider value={actions}>
      {/* Keyboard shortcuts for the whole board. */}
      <div
        className="copper-board"
        ref={frame}
        // Clicking between cards keeps the keys on the board.
        tabIndex={-1}
        onKeyDown={onKeyDown}
        onCopy={onCopy}
        onCut={(event) => onCopy(event, true)}
        onPaste={onPaste}
        onPointerMove={(event) => {
          pointer.current = { x: event.clientX, y: event.clientY };
        }}
        onPointerLeave={() => {
          pointer.current = null;
        }}
      >
        <LockBar vaultId={vaultId} path={path} what="board" />
        <ReactFlow<BoardNode, BoardEdge>
          nodes={nodes}
          edges={edges}
          nodeTypes={boardNodeTypes}
          edgeTypes={boardEdgeTypes}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          snapToGrid={snap}
          snapGrid={SNAP_GRID}
          onNodeDragStart={() => {
            dragging.current = true;
          }}
          onNodeDragStop={() => {
            // The last move can come right after this.
            window.setTimeout(() => {
              dragging.current = false;
              setGuides([]);
            });
          }}
          onSelectionDragStart={() => {
            dragging.current = true;
          }}
          onSelectionDragStop={() => {
            window.setTimeout(() => {
              dragging.current = false;
              setGuides([]);
            });
          }}
          // Handled here, so cards and their arrows are one undo step.
          onBeforeDelete={async ({ nodes: cards, edges: arrows }) => {
            removeItems(
              new Set(cards.map((node) => node.id)),
              new Set(arrows.map((edge) => edge.id)),
            );
            return false;
          }}
          // Groups must stay behind the cards they frame, even when selected.
          elevateNodesOnSelect={false}
          connectionMode={ConnectionMode.Loose}
          forceColorMode={theme}
          proOptions={{ hideAttribution: true }}
          ariaLabelConfig={{
            "node.a11yDescription.default":
              "Press Enter to write on the card or open its file, Space to select it, arrow keys to move it, Tab to add a connected card, Shift and Enter to add one beside it, and Delete to remove it.",
            "edge.a11yDescription.default":
              "Press Enter to label the arrow, Space to select it, and Delete to remove it.",
          }}
          fitView
          fitViewOptions={{ padding: 0.2, maxZoom: 1 }}
          minZoom={0.1}
          maxZoom={4}
          panOnScroll
          zoomOnPinch
          selectionOnDrag={tool === "select"}
          panOnDrag={tool === "select" ? [1, 2] : false}
          deleteKeyCode={readOnly ? null : ["Backspace", "Delete"]}
          nodesDraggable={!readOnly && tool === "select"}
          nodesConnectable={!readOnly}
          elementsSelectable={tool === "select"}
          defaultEdgeOptions={{ type: "board" }}
        >
          <Background gap={24} size={1.2} />
          <Controls showInteractive={false} />
          <MiniMap pannable zoomable ariaLabel="Board overview" />
          <ViewportPortal>
            <svg className="copper-board-strokes" aria-hidden="true">
              {[...strokes, ...(drawing ? [drawing] : [])].map((stroke) => (
                <StrokeShape key={stroke.id} stroke={stroke} />
              ))}
            </svg>
            {guides.length ? (
              <svg className="copper-board-guides" aria-hidden="true">
                {guides.map(({ axis, at, from, to }) => (
                  <line
                    key={`${axis}${at}`}
                    {...(axis === "x"
                      ? { x1: at, x2: at, y1: from, y2: to }
                      : { x1: from, x2: to, y1: at, y2: at })}
                  />
                ))}
              </svg>
            ) : null}
          </ViewportPortal>
          <Panel
            position="top-left"
            className="copper-board-toolbar"
            aria-label="Board tools"
          >
            {toolButton(
              "select",
              "Select and move",
              <MousePointer2 size={15} />,
            )}
            {toolButton("pen", "Pen", <Pencil size={15} />)}
            {toolButton("eraser", "Eraser", <Eraser size={15} />)}
            <span className="copper-board-divider" />
            {action("Text card", <Type size={15} />, () => addText())}
            {action("Sticky note", <StickyNote size={15} />, () =>
              addText("sticky"),
            )}
            {action("Rectangle", <Square size={15} />, () =>
              addText("rectangle"),
            )}
            {action("Ellipse", <Circle size={15} />, () => addText("ellipse"))}
            {action("Diamond", <Diamond size={15} />, () => addText("diamond"))}
            {action("Add a file from the Vault", <FilePlus size={15} />, () =>
              setPicking(true),
            )}
            {action("Add a web link", <LinkIcon size={15} />, addLink)}
            {action("Group selected cards", <Frame size={15} />, addGroup)}
            <span className="copper-board-divider" />
            <div
              className="copper-board-colors"
              role="group"
              aria-label={tool === "pen" ? "Pen color" : "Color"}
            >
              <button
                type="button"
                aria-label="Default color"
                className="copper-board-swatch copper-board-swatch-none"
                disabled={readOnly}
                aria-pressed={
                  tool === "pen" ? penColor === undefined : undefined
                }
                onClick={() => recolor(undefined)}
              />
              {Object.entries(PRESET_COLORS).map(([key, value]) => (
                <button
                  key={key}
                  type="button"
                  aria-label={`Color ${key}`}
                  className="copper-board-swatch"
                  style={{ background: value }}
                  disabled={readOnly}
                  aria-pressed={tool === "pen" ? penColor === key : undefined}
                  onClick={() => recolor(key)}
                />
              ))}
            </div>
            <span className="copper-board-divider" />
            <Tooltip content="Snap to the grid and other cards" side="bottom">
              <IconButton
                label="Snap to the grid and other cards"
                aria-pressed={snap}
                className={snap ? "copper-board-tool-active" : undefined}
                onClick={() => {
                  setSnap(!snap);
                  localStorage.setItem(SNAP_KEY, snap ? "off" : "on");
                }}
              >
                <Magnet size={15} />
              </IconButton>
            </Tooltip>
            {action(
              "Duplicate selected",
              <CopyPlus size={15} />,
              duplicate,
              !nodes.some((node) => node.selected),
            )}
            <DropdownMenu.Root>
              <Tooltip content="Board as a picture" side="bottom">
                <DropdownMenu.Trigger asChild>
                  <IconButton
                    label="Board as a picture"
                    disabled={drawingPicture}
                  >
                    <ImageDown size={15} />
                  </IconButton>
                </DropdownMenu.Trigger>
              </Tooltip>
              <DropdownMenu.Portal>
                <DropdownMenu.Content className="copper-menu" align="end">
                  {(
                    [
                      ["copy", "Copy as picture"],
                      ["png", "Save as PNG…"],
                      ["svg", "Save as SVG…"],
                    ] as const
                  ).map(([how, label]) => (
                    <DropdownMenu.Item
                      key={how}
                      className="copper-menu-item"
                      onSelect={() => void takePicture(how)}
                    >
                      {label}
                    </DropdownMenu.Item>
                  ))}
                </DropdownMenu.Content>
              </DropdownMenu.Portal>
            </DropdownMenu.Root>
            {action(
              "Delete selected",
              <Trash2 size={15} />,
              deleteSelected,
              !hasSelection,
            )}
            {action("Undo", <Undo2 size={15} />, undo, historySize.past === 0)}
            {action(
              "Redo",
              <Redo2 size={15} />,
              redo,
              historySize.future === 0,
            )}
          </Panel>
          <Panel position="bottom-center" className="copper-board-status">
            <span role="status">
              {saveError
                ? `${SAVE_LABELS[saveState]}: ${saveError}`
                : SAVE_LABELS[saveState]}
            </span>
          </Panel>
          {tool !== "select" ? (
            <div
              className={`copper-board-ink-layer copper-board-ink-${tool}`}
              onPointerDown={onInkDown}
              onPointerMove={onInkMove}
              onPointerUp={onInkUp}
              onPointerCancel={onInkCancel}
              onWheel={(event) => {
                // Keep panning available while drawing.
                const viewport = flow.getViewport();
                void flow.setViewport({
                  ...viewport,
                  x: viewport.x - event.deltaX,
                  y: viewport.y - event.deltaY,
                });
              }}
            />
          ) : null}
        </ReactFlow>
        {saveState === "conflict" ? (
          <div className="copper-board-conflict" role="alert">
            <span>
              This board changed on disk. Editing is paused.
              {saveError ? ` That didn’t work: ${saveError}` : ""}
            </span>
            <button
              type="button"
              className="copper-text-button"
              onClick={onReload}
            >
              Reload from disk
            </button>
            <button
              type="button"
              className="copper-text-button"
              onClick={onKeepMine}
            >
              Keep my board
            </button>
          </div>
        ) : null}
        {picking ? (
          <FilePickerDialog
            paths={filePaths}
            onPick={addFile}
            onClose={() => setPicking(false)}
          />
        ) : null}
        {nameDialog}
      </div>
    </BoardActionsContext.Provider>
  );
}

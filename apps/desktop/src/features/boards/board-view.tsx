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
import "@xyflow/react/dist/style.css";
import {
  Circle,
  Diamond,
  Eraser,
  FilePlus,
  Frame,
  Link as LinkIcon,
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
  useMemo,
  useRef,
  useState,
} from "react";
import { IconButton } from "@/components/ui/icon-button";
import { Tooltip } from "@/components/ui/tooltip";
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
import {
  type BoardActions,
  BoardActionsContext,
  boardNodeTypes,
} from "@/features/boards/board-nodes";
import { FilePickerDialog } from "@/features/boards/file-picker-dialog";
import {
  type CanvasDocument,
  type CanvasNode,
  CanvasParseError,
  type CopperShape,
  colorValue,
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
import { collectSupportedFilePaths } from "@/features/file-tree/types";
import { safeExternalUrl } from "@/lib/safe-url";

import "./board.css";

type Tool = "select" | "pen" | "eraser";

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
  initial,
  onChange,
  saveState,
  saveError,
  onReload,
  onKeepMine,
  onOpenFile,
}: {
  vaultId: string;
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
  const groupDrag = useRef<{
    id: string;
    start: { x: number; y: number };
    members: Map<string, { x: number; y: number }>;
  } | null>(null);
  const [picking, setPicking] = useState(false);
  const { requestName, nameDialog } = useFileNameDialog();
  const tree = useVaultTree(vaultId);
  const filePaths = useMemo(
    () => collectSupportedFilePaths(tree.data),
    [tree.data],
  );
  const readOnly = saveState === "conflict";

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
      setNodes(changes.applyTo(nodesRef.current));
      const finished = changes
        .toArray()
        .some(
          (change) =>
            change.type === "remove" ||
            (change.type === "position" && change.dragging === false) ||
            (change.type === "dimensions" && change.resizing === false),
        );
      if (finished) commit();
    },
    [commit, setNodes],
  );

  const onEdgesChange = useCallback(
    (changes: EdgeChangeset<BoardEdge>) => {
      setEdges(changes.applyTo(edgesRef.current));
      if (changes.toArray().some((change) => change.type === "remove"))
        commit();
    },
    [commit, setEdges],
  );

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
    addCard({
      type: "text",
      text: "",
      ...size,
      ...(shape ? { copperShape: shape } : {}),
      ...(shape === "sticky" ? { color: "3" } : {}),
    } as Omit<CanvasNode, "id" | "x" | "y">);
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
    const removed = new Set(
      nodesRef.current.filter((node) => node.selected).map((node) => node.id),
    );
    setNodes(nodesRef.current.filter((node) => !removed.has(node.id)));
    setEdges(
      edgesRef.current.filter(
        (edge) =>
          !edge.selected &&
          !removed.has(edge.source) &&
          !removed.has(edge.target),
      ),
    );
    commit();
  };

  const actions = useMemo<
    BoardActions & {
      updateEdgeLabel: (id: string, label: string, live?: boolean) => void;
    }
  >(
    () => ({
      vaultId,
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
    }),
    [commit, onOpenFile, readOnly, send, setEdges, setNodes, vaultId],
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

  const onKeyDown = (event: React.KeyboardEvent) => {
    const target = event.target as HTMLElement;
    if (target.closest("input, textarea")) return;
    const mod = event.metaKey || event.ctrlKey;
    if (mod && event.key.toLowerCase() === "z") {
      event.preventDefault();
      if (event.shiftKey) redo();
      else undo();
    } else if (mod && event.key.toLowerCase() === "y") {
      event.preventDefault();
      redo();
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
      <div className="copper-board" ref={frame} onKeyDown={onKeyDown}>
        <ReactFlow<BoardNode, BoardEdge>
          nodes={nodes}
          edges={edges}
          nodeTypes={boardNodeTypes}
          edgeTypes={boardEdgeTypes}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          onNodeDragStart={(_, node) => {
            if (node.type !== "group") return;
            const members = new Map<string, { x: number; y: number }>();
            for (const id of cardsInside(node, nodesRef.current)) {
              const member = nodesRef.current.find((item) => item.id === id);
              if (member && !member.selected)
                members.set(id, { ...member.position });
            }
            groupDrag.current = {
              id: node.id,
              start: { ...node.position },
              members,
            };
          }}
          onNodeDrag={(_, node) => {
            const drag = groupDrag.current;
            if (!drag || drag.id !== node.id) return;
            const dx = node.position.x - drag.start.x;
            const dy = node.position.y - drag.start.y;
            setNodes(
              nodesRef.current.map((item) => {
                const origin = drag.members.get(item.id);
                return origin
                  ? {
                      ...item,
                      position: { x: origin.x + dx, y: origin.y + dy },
                    }
                  : item;
              }),
            );
          }}
          onNodeDragStop={() => {
            groupDrag.current = null;
          }}
          // Groups must stay behind the cards they frame, even when selected.
          elevateNodesOnSelect={false}
          connectionMode={ConnectionMode.Loose}
          forceColorMode={theme}
          proOptions={{ hideAttribution: true }}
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
              onPointerCancel={() => setDrawing(null)}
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
            <span>This board changed on disk. Editing is paused.</span>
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

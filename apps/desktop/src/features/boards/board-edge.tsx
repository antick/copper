import {
  BaseEdge,
  EdgeLabelRenderer,
  type EdgeProps,
  getBezierPath,
} from "@xyflow/react";
import { useContext, useState } from "react";
import type { BoardEdge as BoardEdgeModel } from "@/features/boards/board-flow";
import { BoardActionsContext } from "@/features/boards/board-nodes";
import { colorValue } from "@/features/boards/json-canvas";

export interface BoardEdgeActions {
  updateEdgeLabel: (id: string, label: string) => void;
}

export function BoardEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  label,
  data,
  selected,
  markerEnd,
  markerStart,
}: EdgeProps<BoardEdgeModel>) {
  const actions = useContext(BoardActionsContext) as
    | (BoardEdgeActions & { readOnly: boolean })
    | null;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(typeof label === "string" ? label : "");
  const [path, labelX, labelY] = getBezierPath({
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
  });
  const edge = data?.edge;
  const stroke = colorValue(edge?.color) ?? "var(--board-edge)";
  const text = typeof label === "string" ? label : "";
  function commit() {
    setEditing(false);
    if (draft !== text) actions?.updateEdgeLabel(id, draft.trim());
  }
  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        markerEnd={markerEnd}
        markerStart={markerStart}
        style={{ stroke, strokeWidth: selected ? 2.5 : 1.75 }}
        interactionWidth={18}
      />
      <EdgeLabelRenderer>
        <div
          className="copper-board-edge-label nodrag nopan"
          style={{
            transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
          }}
          onDoubleClick={() => {
            if (actions?.readOnly) return;
            setDraft(text);
            setEditing(true);
          }}
        >
          {editing ? (
            <input
              aria-label="Arrow label"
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
          ) : text ? (
            <span>{text}</span>
          ) : selected && !actions?.readOnly ? (
            <span className="copper-board-placeholder">
              Double-click to label
            </span>
          ) : null}
        </div>
      </EdgeLabelRenderer>
    </>
  );
}

export const boardEdgeTypes = { board: BoardEdge };

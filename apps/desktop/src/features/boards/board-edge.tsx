import {
  BaseEdge,
  EdgeLabelRenderer,
  type EdgeProps,
  getBezierPath,
} from "@xyflow/react";
import { useContext } from "react";
import type { BoardEdge as BoardEdgeModel } from "@/features/boards/board-flow";
import {
  type BoardActions,
  BoardActionsContext,
  useEditRequest,
} from "@/features/boards/board-nodes";
import { colorValue } from "@/features/boards/json-canvas";
import { useLiveText } from "@/features/boards/use-live-text";

export interface BoardEdgeActions {
  updateEdgeLabel: (id: string, label: string, live?: boolean) => void;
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
    | (BoardEdgeActions & BoardActions)
    | null;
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
  const edit = useLiveText(text, (value, live) =>
    actions?.updateEdgeLabel(id, value.trim(), live),
  );
  useEditRequest(actions, id, edit.start);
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
            if (!actions?.readOnly && !edit.editing) edit.start();
          }}
        >
          {edit.editing ? (
            <input
              aria-label="Arrow label"
              autoFocus
              value={edit.draft}
              onChange={(event) => edit.change(event.target.value)}
              onBlur={edit.commit}
              onKeyDown={(event) => {
                if (event.key === "Enter") edit.commit();
                if (event.key === "Escape") edit.cancel();
                if (event.key === "Enter" || event.key === "Escape")
                  actions?.focusItem(id);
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

import { useMemo } from "react";
import { pictureArea } from "@/features/boards/board-picture";
import {
  type CanvasDocument,
  type CanvasNode,
  colorValue,
  parseCanvas,
  type Side,
} from "@/features/boards/json-canvas";
import { messageOf } from "@/lib/message-of";
import { fileName } from "@/lib/paths";

/** A board as a still picture, with the start of the text of its cards. */
export function BoardDrawing({ contents }: { contents: string }) {
  const read = useMemo((): { board: CanvasDocument } | { error: string } => {
    try {
      return { board: parseCanvas(contents) };
    } catch (cause) {
      return { error: messageOf(cause) };
    }
  }, [contents]);
  if ("error" in read)
    return <p className="note-embed-message">{read.error}</p>;
  const { nodes, edges, copperStrokes = [] } = read.board;
  const area = pictureArea(nodes, copperStrokes);
  if (!area) return <p className="note-embed-message">This board is empty.</p>;
  const byId = new Map(nodes.map((node) => [node.id, node]));
  // Groups are behind the cards that they hold.
  const ordered = [...nodes].sort(
    (a, b) => Number(b.type === "group") - Number(a.type === "group"),
  );
  return (
    <svg
      className="copper-embed-drawing"
      viewBox={`${area.x} ${area.y} ${area.width} ${area.height}`}
      role="img"
      aria-label="Board"
    >
      {ordered.map((node) => (
        <Card key={node.id} node={node} />
      ))}
      {edges.map((edge) => {
        const from = byId.get(edge.fromNode);
        const to = byId.get(edge.toNode);
        if (!from || !to) return null;
        const [a, b] = [
          sidePoint(from, edge.fromSide, to),
          sidePoint(to, edge.toSide, from),
        ];
        return (
          <g key={edge.id} stroke={colorValue(edge.color) ?? "currentColor"}>
            <line
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              strokeWidth={2}
              opacity={0.55}
            />
            {edge.toEnd !== "none" ? <Arrow from={a} to={b} /> : null}
          </g>
        );
      })}
      {copperStrokes.map(({ id, points, color, size }) => (
        <polyline
          key={id}
          points={points.map(([x, y]) => `${x},${y}`).join(" ")}
          fill="none"
          stroke={colorValue(color) ?? "currentColor"}
          strokeWidth={size}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
    </svg>
  );
}

function Card({ node }: { node: CanvasNode }) {
  const { x, y, width, height } = node;
  const color = colorValue(node.color);
  const text =
    node.type === "text"
      ? String(node.text ?? "")
      : node.type === "file"
        ? fileName(String(node.file ?? ""))
        : node.type === "link"
          ? String(node.url ?? "")
          : "";
  const group = node.type === "group";
  return (
    <g>
      <rect
        x={x}
        y={y}
        width={width}
        height={height}
        rx={10}
        fill={group ? "none" : (color ?? "var(--elevated-bg)")}
        fillOpacity={color ? 0.16 : 1}
        stroke={color ?? "var(--border-strong)"}
        strokeWidth={2}
      />
      {group && node.label ? (
        <text x={x + 4} y={y - 8} fontSize={18} fill="currentColor">
          {String(node.label)}
        </text>
      ) : null}
      {text ? (
        <foreignObject x={x} y={y} width={width} height={height}>
          <div className="copper-embed-card">
            {text.replace(/^#+\s+/gm, "")}
          </div>
        </foreignObject>
      ) : null}
    </g>
  );
}

interface Point {
  x: number;
  y: number;
}

function sidePoint(
  node: CanvasNode,
  side: Side | undefined,
  other: CanvasNode,
): Point {
  const middle = { x: node.x + node.width / 2, y: node.y + node.height / 2 };
  const across = other.x + other.width / 2 - middle.x;
  const down = other.y + other.height / 2 - middle.y;
  const chosen =
    side ??
    (Math.abs(across) > Math.abs(down)
      ? across > 0
        ? "right"
        : "left"
      : down > 0
        ? "bottom"
        : "top");
  if (chosen === "left") return { x: node.x, y: middle.y };
  if (chosen === "right") return { x: node.x + node.width, y: middle.y };
  if (chosen === "top") return { x: middle.x, y: node.y };
  return { x: middle.x, y: node.y + node.height };
}

function Arrow({ from, to }: { from: Point; to: Point }) {
  const turn = (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI;
  return (
    <path
      d="M-12,-6 L0,0 L-12,6"
      fill="none"
      strokeWidth={2}
      transform={`translate(${to.x} ${to.y}) rotate(${turn})`}
    />
  );
}

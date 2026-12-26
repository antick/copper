import { useEffect, useRef } from "react";
import { onThemeChange } from "@/features/diagrams/diagram";
import { createLayout, type Layout } from "@/features/link-map/layout";
import type { LinkMap } from "../../../shared/link-map";

const MIN_ZOOM = 0.1;
const MAX_ZOOM = 4;
/** Names of all notes show from this size on. */
const NAMES_FROM = 1.25;
const CLICK_DISTANCE = 4;

export interface MapControls {
  zoom: (factor: number) => void;
  fit: () => void;
}

const lessMotion = () =>
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

/** Draws the map. A list next to it holds the same notes for the keyboard. */
export function MapCanvas({
  map,
  matches,
  selected,
  onOpen,
  controls,
}: {
  map: LinkMap;
  /** Paths that stand out, or null without a search. */
  matches: ReadonlySet<string> | null;
  /** The note that is open or that the list points at. */
  selected?: string;
  onOpen: (path: string) => void;
  controls?: (controls: MapControls | null) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const view = useRef({ x: 0, y: 0, zoom: 1, moved: false });
  const places = useRef(new Map<string, { x: number; y: number }>());
  const latest = useRef({ matches, selected, onOpen, controls });
  latest.current = { matches, selected, onOpen, controls };
  const redraw = useRef<() => void>(() => undefined);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const { nodes, links } = map;
    const around = nodes.map(() => new Set<number>());
    for (const [a, b] of links) {
      around[a].add(b);
      around[b].add(a);
    }
    const layout: Layout = createLayout(nodes.length, links, (index) =>
      places.current.get(nodes[index].path),
    );
    const radius = (index: number) =>
      3.5 + Math.min(9, Math.sqrt(around[index].size) * 1.7);
    let hovered = -1;
    let frame = 0;
    let settling = true;
    let colors = readColors(canvas);

    function showAll() {
      if (!canvas || !nodes.length) return;
      const xs = [...layout.x].sort((a, b) => a - b);
      const ys = [...layout.y].sort((a, b) => a - b);
      // A few notes far out must not make the rest tiny.
      const cut = nodes.length > 40 ? Math.floor(nodes.length * 0.02) : 0;
      const [left, right] = [xs[cut], xs[xs.length - 1 - cut]];
      const [top, bottom] = [ys[cut], ys[ys.length - 1 - cut]];
      view.current.zoom = Math.min(
        1.6,
        Math.max(
          MIN_ZOOM,
          Math.min(
            canvas.clientWidth / (right - left + 160),
            canvas.clientHeight / (bottom - top + 120),
          ),
        ),
      );
      view.current.x = (left + right) / 2;
      view.current.y = (top + bottom) / 2;
    }

    function draw() {
      if (!canvas || !context) return;
      const scale = window.devicePixelRatio || 1;
      const { clientWidth: width, clientHeight: height } = canvas;
      if (canvas.width !== Math.round(width * scale))
        canvas.width = Math.round(width * scale);
      if (canvas.height !== Math.round(height * scale))
        canvas.height = Math.round(height * scale);
      const { x, y, zoom } = view.current;
      const { matches, selected } = latest.current;
      const at = nodes.findIndex(({ path }) => path === selected);
      const focus = hovered >= 0 ? hovered : -1;
      const strong = (index: number) =>
        focus >= 0
          ? index === focus || around[focus].has(index)
          : !matches || matches.has(nodes[index].path);
      context.setTransform(scale, 0, 0, scale, 0, 0);
      context.clearRect(0, 0, width, height);
      context.translate(width / 2 - x * zoom, height / 2 - y * zoom);
      context.scale(zoom, zoom);
      context.lineWidth = 1 / Math.max(zoom, 0.5);
      for (const lit of [false, true]) {
        context.beginPath();
        for (const [a, b] of links) {
          const own = focus >= 0 && (a === focus || b === focus);
          if (own !== lit) continue;
          context.moveTo(layout.x[a], layout.y[a]);
          context.lineTo(layout.x[b], layout.y[b]);
        }
        context.strokeStyle = lit ? colors.accent : colors.line;
        context.globalAlpha = lit ? 0.9 : focus >= 0 || matches ? 0.35 : 0.8;
        context.stroke();
      }
      nodes.forEach((node, index) => {
        const size = radius(index);
        context.globalAlpha = strong(index) ? 1 : 0.18;
        context.fillStyle =
          node.kind === "board"
            ? colors.board
            : index === at || index === focus || matches?.has(node.path)
              ? colors.accent
              : colors.note;
        context.beginPath();
        if (node.kind === "board")
          context.roundRect(
            layout.x[index] - size,
            layout.y[index] - size,
            size * 2,
            size * 2,
            2.5,
          );
        else
          context.arc(layout.x[index], layout.y[index], size, 0, Math.PI * 2);
        context.fill();
        if (index === at) {
          context.lineWidth = 2 / zoom;
          context.strokeStyle = colors.accent;
          context.beginPath();
          context.arc(
            layout.x[index],
            layout.y[index],
            size + 4 / zoom,
            0,
            Math.PI * 2,
          );
          context.stroke();
          context.lineWidth = 1 / Math.max(zoom, 0.5);
        }
      });
      context.textAlign = "center";
      context.textBaseline = "top";
      context.font = `${12 / zoom}px ${colors.font}`;
      const many = matches && matches.size > 40;
      nodes.forEach((node, index) => {
        const named =
          index === at ||
          (focus >= 0
            ? strong(index) && (index === focus || around[focus].size <= 24)
            : zoom >= NAMES_FROM
              ? strong(index)
              : matches
                ? !many && matches.has(node.path)
                : nodes.length <= 30 || around[index].size >= 8);
        if (!named) return;
        const title =
          node.title.length > 32 ? `${node.title.slice(0, 31)}…` : node.title;
        const left = layout.x[index];
        const top = layout.y[index] + radius(index) + 4 / zoom;
        context.globalAlpha = 1;
        context.lineWidth = 3 / zoom;
        context.strokeStyle = colors.back;
        context.lineJoin = "round";
        context.strokeText(title, left, top);
        context.fillStyle = colors.text;
        context.fillText(title, left, top);
      });
      context.globalAlpha = 1;
    }

    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(tick);
    };
    function tick() {
      frame = 0;
      if (settling) {
        const until = performance.now() + (lessMotion() ? 200 : 7);
        do settling = layout.step();
        while (settling && performance.now() < until);
        if (!view.current.moved) showAll();
        // Without motion the map shows only when it is finished.
        if (settling && lessMotion()) return schedule();
      }
      draw();
      if (settling) schedule();
    }
    redraw.current = schedule;

    const pointer = (event: PointerEvent | WheelEvent) => {
      const box = canvas.getBoundingClientRect();
      const left = event.clientX - box.left - box.width / 2;
      const top = event.clientY - box.top - box.height / 2;
      return {
        left,
        top,
        x: view.current.x + left / view.current.zoom,
        y: view.current.y + top / view.current.zoom,
      };
    };
    const nodeAt = (event: PointerEvent) => {
      const { x, y } = pointer(event);
      let best = -1;
      let nearest = Infinity;
      for (let index = 0; index < nodes.length; index++) {
        const distance = Math.hypot(layout.x[index] - x, layout.y[index] - y);
        if (
          distance < radius(index) + 5 / view.current.zoom &&
          distance < nearest
        ) {
          best = index;
          nearest = distance;
        }
      }
      return best;
    };
    let press: { x: number; y: number; node: number; far: boolean } | undefined;
    const down = (event: PointerEvent) => {
      if (event.button !== 0) return;
      press = {
        x: event.clientX,
        y: event.clientY,
        node: nodeAt(event),
        far: false,
      };
      canvas.setPointerCapture?.(event.pointerId);
    };
    const move = (event: PointerEvent) => {
      if (press) {
        const dx = event.clientX - press.x;
        const dy = event.clientY - press.y;
        if (!press.far && Math.hypot(dx, dy) < CLICK_DISTANCE) return;
        press.far = true;
        press.x = event.clientX;
        press.y = event.clientY;
        view.current.moved = true;
        if (press.node >= 0) {
          layout.x[press.node] += dx / view.current.zoom;
          layout.y[press.node] += dy / view.current.zoom;
        } else {
          view.current.x -= dx / view.current.zoom;
          view.current.y -= dy / view.current.zoom;
        }
        schedule();
        return;
      }
      const next = nodeAt(event);
      if (next === hovered) return;
      hovered = next;
      canvas.style.cursor = next >= 0 ? "pointer" : "grab";
      canvas.title = next >= 0 ? nodes[next].path : "";
      schedule();
    };
    const up = () => {
      const node = press && !press.far ? press.node : -1;
      press = undefined;
      if (node >= 0) latest.current.onOpen(nodes[node].path);
    };
    const leave = () => {
      if (press || hovered < 0) return;
      hovered = -1;
      schedule();
    };
    const zoomBy = (factor: number, left = 0, top = 0) => {
      const { x, y, zoom } = view.current;
      const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom * factor));
      view.current = {
        x: x + left / zoom - left / next,
        y: y + top / zoom - top / next,
        zoom: next,
        moved: true,
      };
      schedule();
    };
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const { left, top } = pointer(event);
      zoomBy(
        Math.exp(-event.deltaY * (event.ctrlKey ? 0.01 : 0.0015)),
        left,
        top,
      );
    };
    canvas.addEventListener("pointerdown", down);
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("pointercancel", up);
    canvas.addEventListener("pointerleave", leave);
    canvas.addEventListener("wheel", wheel, { passive: false });
    const size =
      typeof ResizeObserver === "undefined"
        ? undefined
        : new ResizeObserver(() => {
            if (!view.current.moved) showAll();
            schedule();
          });
    size?.observe(canvas);
    const stopTheme = onThemeChange(() => {
      colors = readColors(canvas);
      schedule();
    });
    latest.current.controls?.({
      zoom: zoomBy,
      fit: () => {
        view.current.moved = false;
        showAll();
        schedule();
      },
    });
    schedule();
    return () => {
      cancelAnimationFrame(frame);
      stopTheme();
      size?.disconnect();
      latest.current.controls?.(null);
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("pointercancel", up);
      canvas.removeEventListener("pointerleave", leave);
      canvas.removeEventListener("wheel", wheel);
      // Notes keep their place when the map changes.
      nodes.forEach(({ path }, index) => {
        places.current.set(path, { x: layout.x[index], y: layout.y[index] });
      });
    };
  }, [map]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: the drawing reads the newest values
  useEffect(() => redraw.current(), [matches, selected]);

  return (
    <canvas
      ref={canvasRef}
      className="copper-link-map-canvas"
      role="img"
      aria-label="Map of links. The list beside it has the same notes."
    />
  );
}

function readColors(element: HTMLElement) {
  const style = getComputedStyle(element);
  const color = (name: string, other: string) =>
    style.getPropertyValue(name).trim() || other;
  return {
    accent: color("--accent", "#3a7"),
    line: color("--border-strong", "#bbb"),
    note: color("--text-tertiary", "#888"),
    board: color("--pill-blue-fg", "#47a"),
    text: color("--text-primary", "#222"),
    back: color("--editor-bg", "#fff"),
    font: style.fontFamily || "sans-serif",
  };
}

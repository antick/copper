import { type EditorView, ViewPlugin } from "@codemirror/view";
import {
  blockAtLine,
  type MovableBlock,
  moveBlockTo,
} from "@/features/editor/extensions/block-move";
import { shouldLimitDecorations } from "@/features/editor/extensions/performance-mode";

/** How far outside the siblings a drop still counts, in pixels. */
const DROP_SLACK = 48;
const AUTO_SCROLL_EDGE = 40;
const AUTO_SCROLL_STEP = 12;
const SVG = "http://www.w3.org/2000/svg";

/**
 * Picks the gap nearest to `y`. `gaps[k]` is the y position above sibling
 * `k`, and the last entry is the bottom of the last sibling. Gaps that are
 * off screen are null. Returns null when `y` is outside the siblings.
 */
export function nearestGap(
  gaps: (number | null)[],
  y: number,
  slack = DROP_SLACK,
): number | null {
  const known = gaps.filter((gap): gap is number => gap !== null);
  if (known.length === 0) return null;
  if (y < Math.min(...known) - slack || y > Math.max(...known) + slack) {
    return null;
  }
  let best: number | null = null;
  for (let k = 0; k < gaps.length; k += 1) {
    const gap = gaps[k];
    if (gap === null) continue;
    if (best === null || Math.abs(gap - y) < Math.abs((gaps[best] ?? 0) - y)) {
      best = k;
    }
  }
  return best;
}

/** Final sibling index for a drop into gap `gap`, or null for no move. */
export function dropTarget(block: MovableBlock, gap: number): number | null {
  if (gap === block.index || gap === block.index + 1) return null;
  return gap > block.index ? gap - 1 : gap;
}

function gripIcon() {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 10 16");
  svg.setAttribute("width", "10");
  svg.setAttribute("height", "16");
  for (const [cx, cy] of [
    [3, 3],
    [7, 3],
    [3, 8],
    [7, 8],
    [3, 13],
    [7, 13],
  ]) {
    const dot = document.createElementNS(SVG, "circle");
    dot.setAttribute("cx", String(cx));
    dot.setAttribute("cy", String(cy));
    dot.setAttribute("r", "1.3");
    dot.setAttribute("fill", "currentColor");
    svg.append(dot);
  }
  return svg;
}

class BlockDragHandle {
  private readonly handle: HTMLElement;
  private readonly indicator: HTMLElement;
  private hovered: MovableBlock | null = null;
  private drag: { block: MovableBlock; gap: number | null } | null = null;

  constructor(private readonly view: EditorView) {
    this.handle = document.createElement("div");
    this.handle.className = "cm-copper-block-handle";
    this.handle.setAttribute("aria-hidden", "true");
    this.handle.title = "Drag to move (Alt+Up or Alt+Down)";
    this.handle.append(gripIcon());
    this.indicator = document.createElement("div");
    this.indicator.className = "cm-copper-block-drop";
    this.indicator.setAttribute("aria-hidden", "true");
    view.dom.append(this.handle, this.indicator);
    this.hide();

    view.dom.addEventListener("mousemove", this.onHover);
    view.dom.addEventListener("mouseleave", this.onLeave);
    view.scrollDOM.addEventListener("scroll", this.onScroll);
    this.handle.addEventListener("pointerdown", this.onPointerDown);
    this.handle.addEventListener("pointermove", this.onPointerMove);
    this.handle.addEventListener("pointerup", this.onPointerUp);
    this.handle.addEventListener("pointercancel", this.cancel);
  }

  update() {
    // Positions go stale after any document or layout change.
    if (!this.drag) this.hide();
  }

  destroy() {
    this.view.dom.removeEventListener("mousemove", this.onHover);
    this.view.dom.removeEventListener("mouseleave", this.onLeave);
    this.view.scrollDOM.removeEventListener("scroll", this.onScroll);
    window.removeEventListener("keydown", this.onKey, true);
    this.handle.remove();
    this.indicator.remove();
  }

  private enabled() {
    const state = this.view.state;
    return !state.readOnly && !shouldLimitDecorations(state);
  }

  private hide() {
    this.hovered = null;
    this.handle.style.display = "none";
    this.indicator.style.display = "none";
  }

  private onHover = (event: MouseEvent) => {
    if (this.drag || event.target === this.handle) return;
    if (this.handle.contains(event.target as Node)) return;
    if (!this.enabled()) return this.hide();
    const pos = this.view.posAtCoords(
      { x: event.clientX, y: event.clientY },
      false,
    );
    const line = this.view.state.doc.lineAt(pos);
    const block = blockAtLine(this.view.state, line.number);
    if (!block || block.index < 0) return this.hide();
    const range = block.siblings[block.index];
    const first = this.view.state.doc.lineAt(range.from);
    const indent = Math.max(first.text.search(/\S/), 0);
    const coords = this.view.coordsAtPos(range.from + indent, 1);
    if (!coords) return this.hide();
    const frame = this.view.dom.getBoundingClientRect();
    const lineHeight = Math.max(coords.bottom - coords.top, 16);
    this.hovered = block;
    Object.assign(this.handle.style, {
      display: "flex",
      top: `${coords.top - frame.top + (lineHeight - 22) / 2}px`,
      left: `${coords.left - frame.left - 24}px`,
    });
  };

  private onLeave = () => {
    if (!this.drag) this.hide();
  };

  private onScroll = () => {
    if (!this.drag) this.hide();
  };

  private onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0 || !this.hovered || !this.enabled()) return;
    event.preventDefault();
    this.handle.setPointerCapture(event.pointerId);
    this.drag = { block: this.hovered, gap: null };
    this.handle.classList.add("cm-copper-block-handle-dragging");
    window.addEventListener("keydown", this.onKey, true);
  };

  private onPointerMove = (event: PointerEvent) => {
    const drag = this.drag;
    if (!drag) return;
    this.autoScroll(event.clientY);
    const { siblings } = drag.block;
    const gaps = siblings.map(
      (range) => this.view.coordsAtPos(range.from, 1)?.top ?? null,
    );
    const last = siblings[siblings.length - 1];
    gaps.push(this.view.coordsAtPos(last.to, -1)?.bottom ?? null);
    const gap = nearestGap(gaps, event.clientY);
    const target = gap === null ? null : dropTarget(drag.block, gap);
    drag.gap = target === null ? null : gap;
    if (gap === null || target === null) {
      this.indicator.style.display = "none";
      return;
    }
    const y = gaps[gap] ?? 0;
    const frame = this.view.dom.getBoundingClientRect();
    const content = this.view.contentDOM.getBoundingClientRect();
    const handleLeft = Number.parseFloat(this.handle.style.left) || 0;
    Object.assign(this.indicator.style, {
      display: "block",
      top: `${y - frame.top - 1}px`,
      left: `${handleLeft}px`,
      width: `${Math.max(content.right - frame.left - handleLeft - 24, 40)}px`,
    });
  };

  private onPointerUp = (event: PointerEvent) => {
    const drag = this.drag;
    this.finish(event.pointerId);
    if (!drag || drag.gap === null) return;
    const target = dropTarget(drag.block, drag.gap);
    // Re-resolve against the current document in case it changed mid-drag.
    const range = drag.block.siblings[drag.block.index];
    const fresh = blockAtLine(
      this.view.state,
      this.view.state.doc.lineAt(range.from).number,
    );
    if (
      target === null ||
      !fresh ||
      fresh.index !== drag.block.index ||
      fresh.siblings.length !== drag.block.siblings.length
    ) {
      return;
    }
    moveBlockTo(this.view, fresh, target);
    this.view.focus();
  };

  private onKey = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || !this.drag) return;
    event.preventDefault();
    event.stopPropagation();
    this.cancel();
  };

  private cancel = () => {
    this.finish();
  };

  private finish(pointerId?: number) {
    if (pointerId !== undefined && this.handle.hasPointerCapture(pointerId)) {
      this.handle.releasePointerCapture(pointerId);
    }
    this.drag = null;
    this.handle.classList.remove("cm-copper-block-handle-dragging");
    window.removeEventListener("keydown", this.onKey, true);
    this.hide();
  }

  private autoScroll(y: number) {
    const scroller = this.view.scrollDOM.getBoundingClientRect();
    if (y < scroller.top + AUTO_SCROLL_EDGE) {
      this.view.scrollDOM.scrollTop -= AUTO_SCROLL_STEP;
    } else if (y > scroller.bottom - AUTO_SCROLL_EDGE) {
      this.view.scrollDOM.scrollTop += AUTO_SCROLL_STEP;
    }
  }
}

/** A drag handle beside the block under the pointer, in live preview. */
export const blockDragHandle = ViewPlugin.fromClass(BlockDragHandle);

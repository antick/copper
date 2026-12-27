import {
  type EditorState,
  Facet,
  type Range,
  StateField,
} from "@codemirror/state";
import {
  type Command,
  Decoration,
  type DecorationSet,
  EditorView,
  keymap,
  ViewPlugin,
  type ViewUpdate,
  WidgetType,
} from "@codemirror/view";
import {
  drawDiagram,
  onThemeChange,
  themeColors,
} from "@/features/diagrams/diagram";
import {
  fenceBlocksOf,
  lineFenceRole,
} from "@/features/editor/extensions/fence-blocks";
import { frontmatterEnd } from "@/features/editor/extensions/live-preview-decorations";
import {
  findHeading,
  goToHeading,
  noteHeadings,
} from "@/features/editor/extensions/note-headings";
import { shouldLimitDecorations } from "@/features/editor/extensions/performance-mode";
import type { EmbedView } from "@/features/embeds/embed-view";
import { inlineFormulas, typeset } from "@/features/formulas/formula";
import { wikiLinkParts } from "../../../../shared/note-links";
import { IMAGE_FILE } from "../../../../shared/note-syntax";

export interface LiveBlock {
  kind: "diagram" | "formula" | "contents" | "embed" | "query" | "card";
  from: number;
  to: number;
  source: string;
}

export type EmbedKind = "embed" | "query" | "card";
type LoadEmbed = (
  target: string,
  resized: () => void,
  kind: EmbedKind,
) => EmbedView;
/** Shows the note that a line such as `![[Note]]` names, or a live list. */
export const embedLoader = Facet.define<LoadEmbed, LoadEmbed | undefined>({
  combine: (values) => values[0],
});

/** Diagrams, formulas and other notes that take whole lines. */
export function findLiveBlocks(state: EditorState): LiveBlock[] {
  if (shouldLimitDecorations(state)) return [];
  const { doc } = state;
  const blocks: LiveBlock[] = [];
  const fences = fenceBlocksOf(state);
  for (const { openLine, closeLine } of fences) {
    const open = doc.line(openLine);
    const language = /^\s*(?:`{3,}|~{3,})\s*(mermaid|query|card)\s*$/i
      .exec(open.text)?.[1]
      .toLowerCase();
    if (
      closeLine === null ||
      !language ||
      (language !== "mermaid" && !state.facet(embedLoader))
    )
      continue;
    const close = doc.line(closeLine);
    blocks.push({
      kind: language === "query" || language === "card" ? language : "diagram",
      from: open.from,
      to: close.to,
      source:
        closeLine > openLine + 1
          ? doc.sliceString(open.to + 1, close.from - 1)
          : "",
    });
  }
  const skip = frontmatterEnd(doc);
  const embeds = Boolean(state.facet(embedLoader));
  let fence = 0;
  let start = 0;
  let from = 0;
  let number = 0;
  // Reading the lines in order is much faster than asking for each one.
  for (const text of doc.iterLines()) {
    number++;
    const at = from;
    from += text.length + 1;
    while (
      fence < fences.length &&
      (fences[fence].closeLine ?? doc.lines) < number
    )
      fence++;
    const block = fences[fence];
    if (at <= skip || (block && number >= block.openLine)) {
      start = 0;
      continue;
    }
    const line = text.trim();
    if (start) {
      if (!line.endsWith("$$")) continue;
      const first = doc.line(start);
      const to = at + text.length;
      blocks.push({
        kind: "formula",
        from: first.from,
        to,
        source: doc.sliceString(
          first.from + first.text.indexOf("$$") + 2,
          at + text.lastIndexOf("$$"),
        ),
      });
      start = 0;
    } else if (/^\s*\[toc\]\s*$/i.test(text)) {
      blocks.push({
        kind: "contents",
        from: at,
        to: at + text.length,
        // The list is drawn again when a heading changes.
        source: JSON.stringify(
          noteHeadings(state)
            .filter(({ id }) => id !== null)
            .map(({ level, label, id }) => [level, label.trim(), id]),
        ),
      });
    } else if (embeds && line.startsWith("![[")) {
      const inner = /^!\[\[([^[\]]+)\]\]$/.exec(line)?.[1];
      const parts = inner && wikiLinkParts(inner);
      if (
        parts &&
        (parts.note || parts.heading) &&
        !IMAGE_FILE.test(parts.note)
      )
        blocks.push({
          kind: "embed",
          from: at,
          to: at + text.length,
          source: parts.note + parts.heading,
        });
    } else if (/^ {0,3}\$\$/.test(text)) {
      if (line.length > 4 && line.endsWith("$$"))
        blocks.push({
          kind: "formula",
          from: at,
          to: at + text.length,
          source: line.slice(2, -2),
        });
      else if (!line.slice(2).includes("$$")) start = number;
    }
  }
  return blocks.sort((a, b) => a.from - b.from);
}

/** Wait while someone types before drawing what is under the cursor. */
const TYPING_MS = 180;
const heights = new Map<string, number>();

/** Follows one element while its block changes, so the last drawing stays. */
interface Drawing {
  turn: number;
  timer: number;
  stop: () => void;
}
const drawings = new WeakMap<HTMLElement, Drawing>();

/** Embeds follow their note until their line changes or goes away. */
const embedded = new WeakMap<
  HTMLElement,
  { source: string; view: EmbedView }
>();

class BlockWidget extends WidgetType {
  constructor(
    private readonly block: LiveBlock,
    /** The source is on screen too, and the drawing follows it. */
    private readonly editing: boolean,
  ) {
    super();
  }
  private get key() {
    return `${this.block.kind}\n${this.block.source}`;
  }
  eq(other: BlockWidget) {
    return other.key === this.key && other.editing === this.editing;
  }
  get estimatedHeight() {
    return heights.get(this.key) ?? (this.block.kind === "diagram" ? 160 : 60);
  }

  toDOM(view: EditorView) {
    const dom = document.createElement("div");
    dom.className = "cm-copper-drawing";
    const picture = document.createElement("div");
    picture.className = "cm-copper-drawing-picture";
    const problem = document.createElement("p");
    problem.className = "cm-copper-drawing-problem";
    problem.hidden = true;
    dom.append(picture, problem);
    drawings.set(dom, {
      turn: 0,
      timer: 0,
      stop:
        this.block.kind === "diagram"
          ? onThemeChange(() => current?.draw(view, dom))
          : () => undefined,
    });
    // The newest widget of this element draws when the theme changes.
    let current: BlockWidget | undefined = this;
    owners.set(dom, (next) => {
      current = next;
    });
    dom.addEventListener("mousedown", (event) => {
      const heading = (event.target as Element).closest<HTMLElement>(
        "[data-id]",
      );
      if (heading) {
        event.preventDefault();
        const target = findHeading(view.state, heading.dataset.id ?? "");
        if (target) goToHeading(view, target.from);
        return;
      }
      if (event.button !== 0 || dom.hasAttribute("data-editing")) return;
      // Links, the source button and text of another note work as usual.
      if (
        (event.target as Element).closest(
          ".note-embed a, .note-embed button, .copper-drawn-view :is(a, button, input, select, [role='button'], .copper-note-card)",
        )
      )
        return;
      event.preventDefault();
      const from = view.posAtDOM(dom);
      const line = view.state.doc.lineAt(from);
      const inside = line.to + 1;
      view.dispatch({
        selection: {
          anchor:
            line.to < view.state.doc.length && dom.hasAttribute("data-lines")
              ? inside
              : this.block.kind === "contents" || this.block.kind === "embed"
                ? line.to
                : line.from + line.text.indexOf("$$") + 2,
        },
        scrollIntoView: true,
      });
      view.focus();
    });
    this.show(dom);
    this.draw(view, dom);
    return dom;
  }

  updateDOM(dom: HTMLElement, view: EditorView) {
    if (dom.dataset.kind !== this.block.kind || !drawings.has(dom))
      return false;
    owners.get(dom)?.(this);
    this.show(dom);
    const drawing = drawings.get(dom);
    if (this.block.kind === "contents") this.draw(view, dom);
    else if (drawing) {
      window.clearTimeout(drawing.timer);
      drawing.timer = window.setTimeout(
        () => this.draw(view, dom),
        this.editing ? TYPING_MS : 0,
      );
    }
    return true;
  }

  private show(dom: HTMLElement) {
    dom.dataset.kind = this.block.kind;
    dom.toggleAttribute("data-editing", this.editing);
    dom.toggleAttribute(
      "data-lines",
      ["diagram", "query", "card"].includes(this.block.kind) ||
        this.block.source.includes("\n"),
    );
  }

  private draw(view: EditorView, dom: HTMLElement) {
    const drawing = drawings.get(dom);
    const [picture, problem] = dom.children as unknown as HTMLElement[];
    if (!drawing) return;
    const turn = ++drawing.turn;
    const { kind, source } = this.block;
    if (kind === "contents") {
      drawContents(view, picture, source);
      return;
    }
    if (kind === "embed" || kind === "query" || kind === "card") {
      const old = embedded.get(dom);
      if (old?.source === source) return;
      const next = view.state.facet(embedLoader)?.(
        source,
        () =>
          view.requestMeasure({
            read: () => heights.set(this.key, dom.offsetHeight),
            key: dom,
          }),
        kind,
      );
      old?.view.destroy();
      if (!next) return;
      embedded.set(dom, { source, view: next });
      picture.replaceChildren(next.dom);
      return;
    }
    const drawn =
      kind === "formula"
        ? typeset(source, true).then((html) => {
            if (turn === drawing.turn) picture.innerHTML = html;
          })
        : drawDiagram(source, themeColors()).then((url) => {
            if (turn !== drawing.turn) return;
            const image = document.createElement("img");
            image.alt = `Diagram: ${source.trim()}`;
            image.onload = () => view.requestMeasure();
            image.src = url;
            picture.replaceChildren(image);
          });
    drawn
      .then(
        () => {
          if (turn !== drawing.turn) return;
          problem.hidden = true;
          picture.classList.remove("cm-copper-drawing-old");
        },
        (cause: Error) => {
          if (turn !== drawing.turn) return;
          problem.textContent = `Can’t draw this ${kind}. ${cause.message}`;
          problem.hidden = false;
          picture.classList.add("cm-copper-drawing-old");
        },
      )
      .finally(() => {
        if (turn !== drawing.turn || !dom.isConnected) return;
        view.requestMeasure({
          read: () => heights.set(this.key, dom.offsetHeight),
          key: dom,
        });
      });
  }

  destroy(dom: HTMLElement) {
    const drawing = drawings.get(dom);
    if (!drawing) return;
    window.clearTimeout(drawing.timer);
    drawing.turn = -1;
    drawing.stop();
    drawings.delete(dom);
    embedded.get(dom)?.view.destroy();
    embedded.delete(dom);
  }
  ignoreEvent() {
    return true;
  }
}

function drawContents(view: EditorView, host: HTMLElement, source: string) {
  const headings = JSON.parse(source) as [number, string, string][];
  const top = Math.min(...headings.map(([level]) => level));
  host.classList.add("cm-copper-contents");
  host.setAttribute("role", "navigation");
  host.setAttribute("aria-label", "Contents");
  host.replaceChildren(
    ...headings.map(([level, label, id]) => {
      const link = document.createElement("button");
      link.type = "button";
      link.dataset.id = id;
      link.style.marginLeft = `${(level - top) * 16}px`;
      link.textContent = label;
      link.onkeydown = (event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        const target = findHeading(view.state, id);
        if (target) goToHeading(view, target.from);
      };
      return link;
    }),
  );
  if (!headings.length) host.textContent = "No headings yet";
}

const owners = new WeakMap<HTMLElement, (widget: BlockWidget) => void>();

interface BlocksValue {
  blocks: LiveBlock[];
  /** Start of each block whose source shows. */
  open: string;
  decorations: DecorationSet;
}

function value(state: EditorState, blocks: LiveBlock[]): BlocksValue {
  const open: number[] = [];
  const found: Range<Decoration>[] = [];
  for (const block of blocks) {
    const editing = state.selection.ranges.some(
      (range) => range.from <= block.to && range.to >= block.from,
    );
    if (editing) open.push(block.from);
    if (editing && (block.kind === "contents" || block.kind === "embed"))
      continue;
    const widget = new BlockWidget(block, editing);
    found.push(
      editing
        ? Decoration.widget({ widget, block: true, side: 1 }).range(block.to)
        : Decoration.replace({ widget, block: true }).range(
            block.from,
            block.to,
          ),
    );
  }
  return { blocks, open: open.join(), decorations: Decoration.set(found) };
}

const blocksField = StateField.define<BlocksValue>({
  create: (state) => value(state, findLiveBlocks(state)),
  update(current, transaction) {
    if (transaction.docChanged)
      return value(transaction.state, findLiveBlocks(transaction.state));
    if (!transaction.selection || !current.blocks.length) return current;
    const next = value(transaction.state, current.blocks);
    return next.open === current.open ? current : next;
  },
  provide: (field) =>
    EditorView.decorations.from(field, (blocks) => blocks.decorations),
});

/** Goes into a drawn block, which the cursor would otherwise jump over. */
const enter =
  (down: boolean): Command =>
  (view) => {
    const { doc, selection } = view.state;
    const range = selection.main;
    if (!range.empty) return false;
    const line = doc.lineAt(range.head);
    const next = line.number + (down ? 1 : -1);
    if (next < 1 || next > doc.lines) return false;
    const target = doc.line(next);
    const block = view.state
      .field(blocksField, false)
      ?.blocks.find(({ from, to }) => target.from >= from && target.to <= to);
    if (!block || (range.head >= block.from && range.head <= block.to))
      return false;
    // A wrapped line has rows of its own to go through first.
    const moved = view.moveVertically(range, down);
    if (moved.head >= line.from && moved.head <= line.to) {
      const row = view.coordsAtPos(range.head);
      const other = view.coordsAtPos(moved.head);
      if (row && other && Math.abs(row.top - other.top) > 2) return false;
    }
    view.dispatch({
      selection: { anchor: down ? target.from : target.to },
      scrollIntoView: true,
      userEvent: "select",
    });
    return true;
  };

class InlineFormula extends WidgetType {
  constructor(private readonly source: string) {
    super();
  }
  eq(other: InlineFormula) {
    return other.source === this.source;
  }
  toDOM(view: EditorView) {
    const dom = document.createElement("span");
    dom.className = "cm-copper-formula";
    dom.textContent = this.source;
    void typeset(this.source, false).then(
      (html) => {
        dom.innerHTML = html;
        view.requestMeasure();
      },
      (cause: Error) => {
        dom.classList.add("cm-copper-formula-problem");
        dom.title = cause.message;
      },
    );
    return dom;
  }
  ignoreEvent() {
    return false;
  }
}

const formulas = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = buildFormulas(view);
    }
    update(update: ViewUpdate) {
      if (
        update.docChanged ||
        update.selectionSet ||
        update.viewportChanged ||
        update.focusChanged
      )
        this.decorations = buildFormulas(update.view);
    }
  },
  { decorations: (plugin) => plugin.decorations },
);

function buildFormulas(view: EditorView) {
  const { state } = view;
  if (shouldLimitDecorations(state)) return Decoration.none;
  const { doc } = state;
  const found: Range<Decoration>[] = [];
  const fences = fenceBlocksOf(state);
  const skip = frontmatterEnd(doc);
  const drawn = state.field(blocksField, false)?.blocks ?? [];
  for (const visible of view.visibleRanges) {
    let line = doc.lineAt(visible.from);
    for (;;) {
      if (
        line.from > skip &&
        line.text.includes("$") &&
        !lineFenceRole(fences, line.number, doc.lines) &&
        !drawn.some(({ from, to }) => line.from >= from && line.to <= to)
      )
        for (const { from, to, source } of inlineFormulas(line.text)) {
          const start = line.from + from;
          const end = line.from + to;
          const editing =
            view.hasFocus &&
            state.selection.ranges.some(
              (range) => range.from <= end && range.to >= start,
            );
          if (!editing)
            found.push(
              Decoration.replace({ widget: new InlineFormula(source) }).range(
                start,
                end,
              ),
            );
        }
      if (line.to >= visible.to || line.number === doc.lines) break;
      line = doc.line(line.number + 1);
    }
  }
  return Decoration.set(found);
}

const theme = EditorView.theme({
  ".cm-copper-drawing": {
    padding: "8px 0",
    cursor: "pointer",
    overflowX: "auto",
  },
  ".cm-copper-drawing[data-editing]": {
    margin: "4px 0 10px",
    padding: "10px 12px",
    border: "1px solid var(--border-subtle)",
    borderRadius: "8px",
    backgroundColor: "var(--pane-bg)",
    cursor: "default",
  },
  ".cm-copper-drawing img": {
    display: "block",
    maxWidth: "100%",
    margin: "auto",
  },
  ".cm-copper-drawing .katex-display": { margin: "0" },
  ".cm-copper-drawing .note-embed": { margin: "0", lineHeight: "1.6" },
  ".cm-copper-contents": {
    display: "grid",
    justifyItems: "start",
    gap: "2px",
    padding: "10px 14px",
    border: "1px solid var(--border-subtle)",
    borderRadius: "10px",
    backgroundColor: "var(--pane-bg)",
    color: "var(--text-tertiary)",
    fontSize: "0.9em",
  },
  ".cm-copper-contents button": {
    color: "var(--accent)",
    cursor: "pointer",
    textAlign: "left",
  },
  ".cm-copper-contents button:hover": { textDecoration: "underline" },
  ".cm-copper-drawing-old": { opacity: "0.55" },
  ".cm-copper-drawing-problem": {
    margin: "6px 0 0",
    color: "var(--destructive)",
    fontSize: "0.85em",
    lineHeight: "1.5",
  },
  ".cm-copper-formula-problem": {
    color: "var(--destructive)",
    fontFamily: "var(--font-mono, monospace)",
    fontSize: "0.9em",
  },
});

/** Draws formulas and diagrams in place of their source. */
export const liveBlocks = [
  blocksField,
  formulas,
  keymap.of([
    { key: "ArrowDown", run: enter(true) },
    { key: "ArrowUp", run: enter(false) },
  ]),
  theme,
];

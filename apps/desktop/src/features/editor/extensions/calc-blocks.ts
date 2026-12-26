import type {
  CompletionContext,
  CompletionResult,
} from "@codemirror/autocomplete";
import { acceptCompletion, completionStatus } from "@codemirror/autocomplete";
import {
  type EditorState,
  Facet,
  Prec,
  type Range,
  StateEffect,
  StateField,
} from "@codemirror/state";
import {
  Decoration,
  type DecorationSet,
  EditorView,
  keymap,
  ViewPlugin,
  type ViewUpdate,
  WidgetType,
} from "@codemirror/view";
import { showNotice } from "@/components/shell/notice";
import {
  currentExchange,
  currentRates,
  onRatesChange,
} from "@/features/calculations/rates";
import { shouldLimitDecorations } from "@/features/editor/extensions/performance-mode";
import { messageOf } from "@/lib/message-of";
import {
  type CalcBlock,
  type CalcLine,
  calculateBlocks,
  isFormula,
  isUnit,
  withAnswers,
} from "../../../../shared/calculate";

/** Asks for a formula. Gets the question and the lines above it. */
export const formulaAsker = Facet.define<
  (question: string, above: string) => Promise<string>,
  ((question: string, above: string) => Promise<string>) | undefined
>({ combine: (values) => values[0] });

const newRates = StateEffect.define<null>();

function copy(text: string, said: string) {
  navigator.clipboard.writeText(text).then(
    () => showNotice({ text: said }),
    () => showNotice({ text: "Couldn’t copy. Try again." }),
  );
}

function button(label: string, run: (button: HTMLButtonElement) => void) {
  const node = document.createElement("button");
  node.type = "button";
  node.textContent = label;
  // The cursor stays in its line.
  node.onmousedown = (event) => event.preventDefault();
  node.onclick = () => run(node);
  return node;
}

class AnswerWidget extends WidgetType {
  constructor(private readonly line: CalcLine) {
    super();
  }
  private get note() {
    const { rate } = this.line;
    // A stored rate is in the line itself.
    if (!rate || rate.stored) return "";
    return `1 ${rate.from} = ${rate.value} ${rate.to}, ${currentRates()?.date ?? ""}`;
  }
  eq(other: AnswerWidget) {
    return (
      other.line.answer === this.line.answer &&
      other.line.total === this.line.total &&
      other.note === this.note
    );
  }
  toDOM() {
    const { answer = "", total } = this.line;
    const dom = document.createElement("span");
    dom.className = "cm-copper-calc-answer";
    if (this.note) {
      const note = document.createElement("small");
      note.textContent = this.note;
      dom.append(note);
    }
    const value = button(answer, () => copy(answer, `Copied ${answer}`));
    value.title = "Copy this answer";
    value.setAttribute("aria-label", `Copy answer ${answer}`);
    if (total) value.dataset.total = "";
    dom.append(value);
    return dom;
  }
  ignoreEvent() {
    return true;
  }
}

/** Where to ask for the formula of a question. */
class AskWidget extends WidgetType {
  constructor(private readonly line: CalcLine) {
    super();
  }
  eq(other: AskWidget) {
    return other.line.question === this.line.question;
  }
  toDOM(view: EditorView) {
    const dom = document.createElement("span");
    dom.className = "cm-copper-calc-answer";
    const { question = "" } = this.line;
    dom.append(
      button("Ask AI", (node) => {
        const ask = view.state.facet(formulaAsker);
        if (!ask) return;
        const at = view.state.doc.lineAt(view.posAtDOM(dom));
        const block = blocksOf(view.state).find(
          ({ start, lines }) =>
            at.number > start && at.number <= start + lines.length,
        );
        if (!block) return;
        // The lines above in this block are sent, and all names of the note
        // with their values. The writing and assistant guides say so too.
        const above = [
          // Names from the note around the block.
          ...block.names
            .filter(
              ({ name }) =>
                !block.lines.some(({ text }) =>
                  text.trimStart().startsWith(`${name} =`),
                ),
            )
            .map(({ name, value }) => `${name} = ${value}`),
          ...block.lines
            .filter(({ line }) => line < at.number - 1)
            .map(({ text }) => text),
        ].join("\n");
        node.disabled = true;
        node.textContent = "Asking…";
        ask(question, above)
          .then((reply) => {
            const formula = reply
              .trim()
              .replace(/^`+|`+$/g, "")
              .replace(/^=\s*/, "")
              .trim();
            if (!dom.isConnected) return;
            const line = view.state.doc.lineAt(view.posAtDOM(dom));
            if (line.text !== at.text)
              throw new Error("The question changed, so nothing was added.");
            if (!isFormula(view.state.doc.toJSON(), line.number - 1, formula))
              throw new Error(
                "The reply was not a formula. Nothing was added.",
              );
            view.dispatch({
              changes: { from: line.to, insert: ` = ${formula}` },
              userEvent: "input.complete",
            });
          })
          .catch((cause: unknown) => {
            node.disabled = false;
            node.textContent = "Ask AI";
            showNotice({ text: messageOf(cause) });
          });
      }),
    );
    return dom;
  }
  ignoreEvent() {
    return true;
  }
}

class FooterWidget extends WidgetType {
  private readonly text: string;
  constructor(private readonly block: CalcBlock) {
    super();
    this.text = withAnswers(block);
  }
  eq(other: FooterWidget) {
    return other.text === this.text && other.block.total === this.block.total;
  }
  toDOM() {
    const dom = document.createElement("div");
    dom.className = "cm-copper-calc-footer";
    dom.append(
      button("Copy with answers", () => copy(this.text, "Copied with answers")),
    );
    if (this.block.total) {
      const total = this.block.total;
      const label = document.createElement("span");
      label.textContent = "Total";
      const value = button(total, () => copy(total, `Copied ${total}`));
      value.setAttribute("aria-label", `Copy total ${total}`);
      dom.append(label, value);
    }
    return dom;
  }
  ignoreEvent() {
    return true;
  }
}

interface CalcValue {
  blocks: CalcBlock[];
  /** Line of the cursor, when it is in a block. */
  current: number;
  decorations: DecorationSet;
}

const compute = (state: EditorState) =>
  shouldLimitDecorations(state)
    ? []
    : calculateBlocks(state.doc.toJSON(), currentExchange());

function value(state: EditorState, blocks: CalcBlock[]): CalcValue {
  const { doc, selection } = state;
  const cursor = doc.lineAt(selection.main.head).number;
  const found: Range<Decoration>[] = [];
  let current = 0;
  for (const block of blocks) {
    for (const item of block.lines) {
      const line = doc.line(item.line + 1);
      if (line.number === cursor) current = cursor;
      found.push(
        Decoration.line({
          class: `cm-copper-calc-line cm-copper-calc-${item.kind}${line.number === cursor ? " cm-copper-calc-current" : ""}`,
        }).range(line.from),
      );
      const widget =
        item.answer !== undefined
          ? new AnswerWidget(item)
          : item.kind === "question" &&
              item.question &&
              state.facet(formulaAsker)
            ? new AskWidget(item)
            : null;
      if (widget)
        found.push(Decoration.widget({ widget, side: 1 }).range(line.to));
    }
    const last = block.lines.at(-1);
    if (last && block.lines.some(({ answer }) => answer !== undefined))
      found.push(
        Decoration.widget({
          widget: new FooterWidget(block),
          block: true,
          side: 1,
        }).range(doc.line(last.line + 1).to),
      );
  }
  return { blocks, current, decorations: Decoration.set(found, true) };
}

const calcField = StateField.define<CalcValue>({
  create: (state) => value(state, compute(state)),
  update(before, transaction) {
    const { state, docChanged, selection, effects } = transaction;
    if (docChanged || effects.some((effect) => effect.is(newRates)))
      return value(state, compute(state));
    if (!selection || !before.blocks.length) return before;
    const next = value(state, before.blocks);
    return next.current === before.current ? before : next;
  },
  provide: (field) =>
    EditorView.decorations.from(field, (calc) => calc.decorations),
});

const blocksOf = (state: EditorState) =>
  state.field(calcField, false)?.blocks ?? [];

/**
 * Writes the rate into a line once the cursor leaves it, so its answer stays
 * the same when the rates change.
 */
const storeRates = ViewPlugin.fromClass(
  class {
    private edited = 0;
    private readonly stop: () => void;
    constructor(private readonly view: EditorView) {
      this.stop = onRatesChange(() =>
        // Rates can arrive while the editor is being drawn.
        queueMicrotask(() => {
          if (view.dom.isConnected)
            view.dispatch({ effects: newRates.of(null) });
        }),
      );
    }
    update(update: ViewUpdate) {
      const { state } = update;
      const line = state.doc.lineAt(state.selection.main.head).number;
      if (update.docChanged) {
        const typed = update.transactions.some(
          (transaction) =>
            transaction.isUserEvent("input") ||
            transaction.isUserEvent("delete"),
        );
        // A line above can come or go while the cursor moves on.
        if (typed && this.edited !== line) this.store(this.edited);
        this.edited = typed ? line : 0;
      } else if (update.selectionSet && this.edited && this.edited !== line) {
        this.store(this.edited);
        this.edited = 0;
      }
    }
    private store(number: number) {
      if (!number) return;
      queueMicrotask(() => {
        const { state } = this.view;
        if (state.readOnly || !this.view.dom.isConnected) return;
        const item = blocksOf(state)
          .flatMap(({ lines }) => lines)
          .find(({ line }) => line === number - 1);
        if (!item?.rate || item.rate.stored) return;
        const formula = item.text.slice(0, item.end);
        const end = formula.replace(/\s*=\s*$/, "").length;
        this.view.dispatch({
          changes: {
            from: state.doc.line(number).from + end,
            insert: ` @ ${item.rate.value}`,
          },
          userEvent: "input.complete",
        });
      });
    }
    destroy() {
      this.stop();
    }
  },
);

/** Names of the note, and words for totals, while a sum is written. */
export function calcCompletions(
  context: CompletionContext,
): CompletionResult | null {
  const { state, pos } = context;
  const line = state.doc.lineAt(pos);
  const block = blocksOf(state).find(({ lines }) =>
    lines.some(
      (item) =>
        item.line === line.number - 1 &&
        !["heading", "comment"].includes(item.kind),
    ),
  );
  if (!block) return null;
  const before = line.text.slice(0, pos - line.from);
  const typed = /[\p{L}_][\p{L}\p{M}\p{N}_ ]*$/u.exec(before)?.[0];
  // What follows a number is its unit.
  if (!typed || /[\d.]\s*$/.test(before.slice(0, -typed.length))) return null;
  const own = block.lines.find((item) => item.line === line.number - 1);
  const names = [
    ...block.names
      // The name that this line sets.
      .filter(({ name }) => !own?.text.trim().startsWith(`${name} =`))
      .map(({ name, value }) => ({ label: name, detail: value })),
    { label: "total", detail: "Lines above" },
    { label: "average", detail: "Lines above" },
  ];
  // `rent + hou` ends in the start of a name, and so can `day r`.
  const words = typed.split(" ");
  for (let at = 0; at < words.length; at++) {
    const start = words.slice(at).join(" ");
    // Enter must not turn a finished unit, as in `$25/h`, into a name.
    if (!start.trim() || isUnit(start)) break;
    const needle = start.toLowerCase();
    const options = names.filter(
      ({ label }) =>
        label.toLowerCase().startsWith(needle) &&
        label.toLowerCase() !== needle,
    );
    if (options.length)
      return {
        from: pos - start.length,
        filter: false,
        options: options.map((option) => ({ ...option, type: "calculation" })),
      };
  }
  return null;
}

const theme = EditorView.theme({
  ".cm-copper-calc-line": {
    position: "relative",
    paddingRight: "min(46%, 260px) !important",
  },
  ".cm-copper-calc-heading": { fontWeight: "650" },
  ".cm-copper-calc-comment": { color: "var(--text-tertiary)" },
  ".cm-copper-calc-current": {
    boxShadow: "inset 3px 0 0 var(--accent)",
    backgroundColor:
      "color-mix(in srgb, var(--accent) 8%, var(--code-block-bg, #f3f1eb)) !important",
  },
  ".cm-copper-calc-answer": {
    position: "absolute",
    top: "0",
    right: "8px",
    display: "inline-flex",
    maxWidth: "min(44%, 250px)",
    alignItems: "baseline",
    gap: "8px",
    userSelect: "none",
  },
  ".cm-copper-calc-answer small": {
    overflow: "hidden",
    color: "var(--text-tertiary)",
    fontSize: "10.5px",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  ".cm-copper-calc-answer button, .cm-copper-calc-footer button": {
    overflow: "hidden",
    padding: "2px 6px",
    borderRadius: "5px",
    color: "var(--accent)",
    cursor: "pointer",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  ".cm-copper-calc-answer small + button": { flex: "none" },
  ".cm-copper-calc-answer button:hover, .cm-copper-calc-footer button:hover": {
    backgroundColor: "var(--accent-muted)",
  },
  ".cm-copper-calc-answer button:disabled": { color: "var(--text-tertiary)" },
  ".cm-copper-calc-answer button[data-total]": {
    borderTop: "1px solid var(--border-strong)",
    borderRadius: "0 0 5px 5px",
    fontWeight: "700",
  },
  ".cm-copper-calc-footer": {
    display: "flex",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: "6px",
    padding: "4px 8px 6px",
    backgroundColor: "var(--code-block-bg, #f3f1eb)",
    color: "var(--text-tertiary)",
    fontFamily: "var(--font-mono, ui-monospace, monospace)",
    fontSize: "12px",
  },
  ".cm-copper-calc-footer button:first-child": {
    marginRight: "auto",
    fontFamily: "var(--font-ui)",
  },
  ".cm-copper-calc-footer span + button": { fontWeight: "700" },
});

/** Shows answers beside the lines of `calc` blocks while they are written. */
export const calcBlocks = [
  calcField,
  storeRates,
  Prec.high(
    keymap.of([
      {
        key: "Tab",
        run: (view) =>
          blocksOf(view.state).length > 0 &&
          (view.state.field(calcField, false)?.current ?? 0) > 0 &&
          completionStatus(view.state) === "active" &&
          acceptCompletion(view),
      },
    ]),
  ),
  theme,
];

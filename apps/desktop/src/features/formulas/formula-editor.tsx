import type { EditorView } from "@codemirror/view";
import { useEffect, useRef, useState } from "react";
import { isInTable } from "@/features/editor/extensions/link-popup";
import { SettingsButton } from "@/features/settings/settings-controls";
import { SettingsDialog } from "@/features/settings/settings-dialog";
import { useEffectiveTheme } from "@/features/settings/settings-provider";
import "./formula-editor.css";

const EVENT = "copper:formula-editor";
export const requestFormulaEditor = () =>
  window.dispatchEvent(new Event(EVENT));

export interface FormulaPlace {
  from: number;
  to: number;
  latex: string;
  block: boolean;
}

/** The formula around the cursor, or an empty one to put there. */
export function formulaAt(doc: string, from: number, to = from): FormulaPlace {
  for (const match of doc.matchAll(/\$\$([\s\S]+?)\$\$/g)) {
    const start = match.index;
    const end = start + match[0].length;
    if (from >= start && to <= end)
      return { from: start, to: end, latex: match[1].trim(), block: true };
  }
  const start = doc.lastIndexOf("\n", from - 1) + 1;
  const stop = doc.indexOf("\n", from);
  const line = doc.slice(start, stop < 0 ? undefined : stop);
  for (const match of line.matchAll(
    /(?<![\\$])\$(?=\S)([^$\n]*?\S)\$(?![\d$])/g,
  )) {
    const at = start + match.index;
    if (from >= at && to <= at + match[0].length)
      return {
        from: at,
        to: at + match[0].length,
        latex: match[1],
        block: false,
      };
  }
  // A formula on a line of its own is a block.
  return { from, to, latex: doc.slice(from, to), block: !line.trim() };
}

/** The Markdown of a formula. `indent` starts the later lines of a block. */
export function formulaSource(latex: string, block: boolean, indent = "") {
  if (!block) return `$${latex.trim().replace(/\s*\n\s*/g, " ")}$`;
  const lines = latex.trim().split("\n");
  return ["$$", ...lines.map((line) => line.trim()), "$$"].join(`\n${indent}`);
}

/** Puts a formula in its place. A block gets empty lines around it. */
export function formulaChange(
  doc: string,
  { from, to }: Pick<FormulaPlace, "from" | "to">,
  latex: string,
  block: boolean,
): { from: number; to: number; insert: string; cursor: number } {
  if (!block) {
    const insert = formulaSource(latex, false);
    return { from, to, insert, cursor: from + insert.length };
  }
  const stop = doc.indexOf("\n", to);
  const before = doc.slice(
    from ? doc.lastIndexOf("\n", from - 1) + 1 : 0,
    from,
  );
  const after = doc.slice(to, stop < 0 ? undefined : stop);
  // In a quote or a list, the lines of the block belong to it too.
  const [start = "", quote = "", mark = ""] =
    /^(\s*(?:>[ \t]?)*)((?:[-*+]|\d{1,9}[.)])[ \t]+)?/.exec(before) ?? [];
  const indent = quote + " ".repeat(mark.length);
  const gap = `\n${indent.trimEnd()}\n${indent}`;
  const drawn =
    (before.slice(start.length).trim() ? gap : "") +
    formulaSource(latex, true, indent);
  const first = drawn.startsWith("$$")
    ? from
    : from - (before.length - before.trimEnd().length);
  return {
    from: first,
    to: after.trim() ? to + (after.length - after.trimStart().length) : to,
    insert: drawn + (after.trim() ? gap : ""),
    cursor: first + drawn.length,
  };
}

/** Writes formulas the way they look. */
export function FormulaEditor({ view }: { view: EditorView }) {
  const [place, setPlace] = useState<FormulaPlace & { doc: string }>();
  const [latex, setLatex] = useState("");
  const [block, setBlock] = useState(false);
  useEffect(() => {
    const open = () => {
      if (view.state.readOnly) return;
      const doc = view.state.doc.toString();
      const { from, to } = view.state.selection.main;
      const found = formulaAt(doc, from, to);
      setPlace({ ...found, doc });
      setLatex(found.latex);
      setBlock(found.block);
    };
    window.addEventListener(EVENT, open);
    return () => window.removeEventListener(EVENT, open);
  }, [view]);
  if (!place) return null;
  const close = () => {
    setPlace(undefined);
    view.focus();
  };
  return (
    <SettingsDialog
      title="Formula"
      description="Type the formula, or its LaTeX in the field below. / makes a fraction, ^ goes up and _ goes down."
      open
      wide
      onReturnFocus={() => view.focus()}
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <form
        className="copper-formula-editor"
        onSubmit={(event) => {
          event.preventDefault();
          // The note can change while the dialog is open.
          if (latex.trim() && view.state.doc.toString() === place.doc) {
            const { cursor, ...changes } = formulaChange(
              place.doc,
              place,
              latex,
              // A cell of a table has only one line.
              block && !isInTable(view.state, place.from),
            );
            view.dispatch({
              changes,
              selection: { anchor: cursor },
              scrollIntoView: true,
              userEvent: "input.formula",
            });
          }
          close();
        }}
      >
        <MathField value={latex} onChange={setLatex} />
        <label>
          LaTeX
          <textarea
            rows={3}
            spellCheck={false}
            value={latex}
            onChange={(event) => setLatex(event.target.value)}
          />
        </label>
        <footer>
          <label className="copper-formula-block">
            <input
              type="checkbox"
              checked={block}
              onChange={(event) => setBlock(event.target.checked)}
            />
            On its own line
          </label>
          <button type="button" className="copper-text-button" onClick={close}>
            Cancel
          </button>
          <SettingsButton type="submit" disabled={!latex.trim()}>
            {place.latex ? "Change formula" : "Insert formula"}
          </SettingsButton>
        </footer>
      </form>
    </SettingsDialog>
  );
}

interface MathElement extends HTMLElement {
  value: string;
  setValue: (value: string, options: { silenceNotifications: boolean }) => void;
}

/** The field is large, so it loads with the first formula. */
function MathField({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const field = useRef<MathElement>(null);
  const latest = useRef({ value, onChange });
  latest.current = { value, onChange };
  const [failed, setFailed] = useState(false);
  const theme = useEffectiveTheme();
  useEffect(() => {
    let live = true;
    void Promise.all([import("mathlive"), import("mathlive/fonts.css")]).then(
      ([{ MathfieldElement }]) => {
        if (!live || !host.current) return;
        // The fonts come with the style sheet, and Copper makes no sounds.
        MathfieldElement.fontsDirectory = null;
        MathfieldElement.soundsDirectory = null;
        const element = new MathfieldElement({
          mathVirtualKeyboardPolicy: "manual",
        }) as unknown as MathElement;
        element.setAttribute("aria-label", "Formula");
        element.value = latest.current.value;
        element.addEventListener("input", () =>
          latest.current.onChange(element.value),
        );
        host.current.replaceChildren(element);
        field.current = element;
        element.focus();
      },
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => {
    if (field.current && field.current.value !== value)
      field.current.setValue(value, { silenceNotifications: true });
  }, [value]);
  if (failed)
    return (
      <p role="alert">The formula field could not load. Use LaTeX below.</p>
    );
  return (
    <div ref={host} className="copper-math-field" data-theme={theme}>
      Opening…
    </div>
  );
}

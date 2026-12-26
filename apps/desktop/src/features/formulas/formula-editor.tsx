import type { EditorView } from "@codemirror/view";
import { useEffect, useRef, useState } from "react";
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

export const formulaSource = (latex: string, block: boolean) =>
  block ? `$$\n${latex.trim()}\n$$` : `$${latex.trim()}$`;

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
            const insert = formulaSource(latex, block);
            view.dispatch({
              changes: { from: place.from, to: place.to, insert },
              selection: { anchor: place.from + insert.length },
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

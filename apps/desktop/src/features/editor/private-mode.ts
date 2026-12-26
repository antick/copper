import {
  type EditorState,
  type Extension,
  RangeSetBuilder,
  StateField,
} from "@codemirror/state";
import { Decoration, EditorView } from "@codemirror/view";
import { useSyncExternalStore } from "react";
import { sentencesAt } from "@/features/editor/text-commands";

let on = false;
const listeners = new Set<() => void>();

/** Blurs notes for people nearby, until Copper closes or it is turned off. */
export function togglePrivateMode() {
  on = !on;
  document.documentElement.toggleAttribute("data-private", on);
  for (const listener of listeners) listener();
}
export const usePrivateMode = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => on,
  );

const veil = Decoration.mark({ class: "cm-copper-veil" });

/** Everything outside the sentence or the selection that is being written. */
export function veiled(state: EditorState) {
  const { main } = state.selection;
  const own = main.empty
    ? sentencesAt(state, main.head).find(
        ({ from, to }) => main.head >= from && main.head <= to,
      )
    : main;
  const builder = new RangeSetBuilder<Decoration>();
  const { doc } = state;
  let at = 0;
  for (const line of doc.iterLines()) {
    const end = at + line.length;
    const from = own ? Math.max(at, Math.min(end, own.from)) : end;
    const to = own ? Math.max(at, Math.min(end, own.to)) : end;
    if (from > at) builder.add(at, from, veil);
    if (end > to) builder.add(to, end, veil);
    at = end + 1;
  }
  return builder.finish();
}

export const privateText: Extension = [
  StateField.define({
    create: veiled,
    update: (value, transaction) =>
      transaction.docChanged || transaction.selection
        ? veiled(transaction.state)
        : value,
    provide: (field) => EditorView.decorations.from(field),
  }),
  EditorView.theme({
    ".cm-copper-veil": { filter: "blur(5px)" },
    ".cm-copper-image, .cm-copper-table-frame, .cm-copper-drawing, .note-embed":
      { filter: "blur(9px)" },
  }),
];

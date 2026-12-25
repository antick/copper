import {
  type EditorState,
  type Extension,
  StateField,
} from "@codemirror/state";
import { fenceBlocksOf } from "@/features/editor/extensions/fence-blocks";
import { type Offer, showOffers } from "@/features/editor/extensions/offers";
import { guessLanguage } from "@/features/editor/guess-language";

/** The language for the code block at the cursor, when it names none. */
function offerAt(state: EditorState): Offer | null {
  const cursor = state.doc.lineAt(state.selection.main.head).number;
  const block = fenceBlocksOf(state).find(
    ({ openLine, closeLine }) =>
      closeLine !== null && openLine <= cursor && cursor <= closeLine,
  );
  if (!block?.closeLine) return null;
  const open = state.doc.line(block.openLine);
  if (!/^\s*(?:`{3,}|~{3,})$/.test(open.text)) return null;
  const language = guessLanguage(
    state.sliceDoc(open.to, state.doc.line(block.closeLine).from),
  );
  return language
    ? { at: open.to, insert: language, label: `Code language ${language}` }
    : null;
}

const offered = StateField.define<Offer | null>({
  create: offerAt,
  update: (value, transaction) =>
    transaction.docChanged || transaction.selection
      ? offerAt(transaction.state)
      : value,
});

/** Offers a language for a code block that has none. */
export const codeLanguage: Extension = [offered, showOffers(offered)];

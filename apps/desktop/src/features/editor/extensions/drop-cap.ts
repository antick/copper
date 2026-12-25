import { type EditorState, StateField } from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView } from "@codemirror/view";
import { frontmatterEnd } from "@/features/editor/extensions/live-preview-decorations";
import { wantsDropCap } from "../../../../shared/drop-cap";

const letter = Decoration.mark({ class: "cm-copper-drop-cap" });
const paragraph = Decoration.line({ class: "cm-copper-drop-cap-line" });
/** Quotes and one emphasis mark can stand before the letter. */
const FIRST_LETTER = /^(?:\*\*|__|[*_])?["'“‘«(¿¡]?([\p{L}\p{N}]\p{M}*)/u;

function build(state: EditorState): DecorationSet {
  const { doc } = state;
  const end = frontmatterEnd(doc);
  if (end < 0 || !wantsDropCap(doc.sliceString(0, end))) return Decoration.none;
  for (let n = doc.lineAt(end).number + 1; n <= doc.lines; n += 1) {
    const line = doc.line(n);
    if (!line.text.trim() || /^ {0,3}#{1,6}\s/.test(line.text)) continue;
    // Lists, images and code start with other characters.
    if (/^\d+[.)]\s/.test(line.text)) return Decoration.none;
    const match = FIRST_LETTER.exec(line.text);
    if (!match) return Decoration.none;
    const at = line.from + match[0].length - match[1].length;
    return Decoration.set([
      paragraph.range(line.from),
      letter.range(at, at + match[1].length),
    ]);
  }
  return Decoration.none;
}

/** Draws the first letter of a note large when its properties ask for it. */
export const dropCap = StateField.define<DecorationSet>({
  create: build,
  update: (value, transaction) =>
    transaction.docChanged ? build(transaction.state) : value,
  provide: (field) => EditorView.decorations.from(field),
});

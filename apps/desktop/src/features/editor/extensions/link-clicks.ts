import { EditorView, ViewPlugin } from "@codemirror/view";
import {
  fenceBlocksOf,
  isPosInFence,
} from "@/features/editor/extensions/fence-blocks";
import {
  bareDestination,
  LINK_DESTINATION,
} from "../../../../shared/vault-links";

export type EditorLink =
  | { kind: "url"; target: string }
  | { kind: "path"; target: string }
  | { kind: "wiki"; target: string };

const MARKDOWN_LINK = new RegExp(
  String.raw`(!?)\[([^\]]*)\]\((${LINK_DESTINATION})(?:\s+"[^"]*")?\)`,
  "g",
);
const WIKI_LINK = /(!?)\[\[([^\]]+)\]\]/g;
const BARE_URL = /https?:\/\/[^\s<>()[\]]+[^\s<>()[\].,;:!?'"]/g;

/** The link under a column of a line, ignoring images and embeds. */
export function linkAt(line: string, column: number): EditorLink | null {
  const inside = (match: RegExpMatchArray) => {
    const start = match.index ?? 0;
    return column >= start && column <= start + match[0].length;
  };
  for (const match of line.matchAll(MARKDOWN_LINK)) {
    if (!inside(match)) continue;
    if (match[1]) return null;
    const href = bareDestination(match[3] ?? "");
    if (/^[a-z][a-z0-9+.-]*:/i.test(href)) {
      return /^https?:/i.test(href) ? { kind: "url", target: href } : null;
    }
    return href.startsWith("#") ? null : { kind: "path", target: href };
  }
  for (const match of line.matchAll(WIKI_LINK)) {
    if (!inside(match)) continue;
    if (match[1]) return null;
    const target = (match[2] ?? "").split("|")[0]?.trim() ?? "";
    return target ? { kind: "wiki", target } : null;
  }
  for (const match of line.matchAll(BARE_URL)) {
    if (inside(match)) return { kind: "url", target: match[0] };
  }
  return null;
}

function isModifierClick(event: MouseEvent | KeyboardEvent) {
  return event.metaKey || event.ctrlKey;
}

/**
 * Opens links with Cmd+click (macOS) or Ctrl+click. A plain click keeps
 * placing the cursor, so editing a link stays easy. While the modifier is
 * held, links show a pointer cursor.
 */
export function linkClicks(open: (link: EditorLink) => void) {
  const modifierHint = ViewPlugin.fromClass(
    class {
      constructor(private readonly view: EditorView) {
        window.addEventListener("keydown", this.onKey);
        window.addEventListener("keyup", this.onKey);
        window.addEventListener("blur", this.onBlur);
      }
      onKey = (event: KeyboardEvent) => {
        this.view.dom.classList.toggle(
          "cm-copper-link-modifier",
          isModifierClick(event),
        );
      };
      onBlur = () => {
        this.view.dom.classList.remove("cm-copper-link-modifier");
      };
      destroy() {
        window.removeEventListener("keydown", this.onKey);
        window.removeEventListener("keyup", this.onKey);
        window.removeEventListener("blur", this.onBlur);
      }
    },
  );
  return [
    modifierHint,
    EditorView.domEventHandlers({
      mousedown(event, view) {
        if (event.button !== 0 || !isModifierClick(event)) return false;
        const pos = view.posAtCoords({ x: event.clientX, y: event.clientY });
        if (pos === null) return false;
        if (isPosInFence(view.state.doc, pos, fenceBlocksOf(view.state))) {
          return false;
        }
        const line = view.state.doc.lineAt(pos);
        const link = linkAt(line.text, pos - line.from);
        if (!link) return false;
        event.preventDefault();
        open(link);
        return true;
      },
    }),
  ];
}

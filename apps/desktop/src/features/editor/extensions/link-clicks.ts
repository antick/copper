import { Facet } from "@codemirror/state";
import { EditorView, ViewPlugin } from "@codemirror/view";
import {
  fenceBlocksOf,
  isPosInFence,
} from "@/features/editor/extensions/fence-blocks";
import { wikiLinkParts } from "../../../../shared/note-links";
import { tagPlaces } from "../../../../shared/tags";
import {
  bareDestination,
  LINK_DESTINATION,
} from "../../../../shared/vault-links";

export type EditorLink =
  | { kind: "url"; target: string }
  | { kind: "path"; target: string }
  | { kind: "wiki"; target: string }
  | { kind: "tag"; target: string };

/** The text of a link. A picture in it has an address of its own. */
export const LINK_TEXT = String.raw`(?:!\[[^\]]*\]\((?:${LINK_DESTINATION})(?:\s+"[^"]*")?\)|[^\]])*`;
const MARKDOWN_LINK = new RegExp(
  String.raw`(!?)\[(${LINK_TEXT})\]\((${LINK_DESTINATION})(?:\s+"[^"]*")?\)`,
  "g",
);
const WIKI_LINK = /(!?)\[\[([^\]]+)\]\]/g;
const BARE_URL = /https?:\/\/[^\s<>()[\]]+[^\s<>()[\].,;:!?'"]/g;

/** Opens a link of the note. Drawn blocks such as tables use it too. */
export const linkOpener = Facet.define<(link: EditorLink) => void>();

export interface LinkRange {
  link: EditorLink;
  /** Columns of the whole link in its line. */
  from: number;
  to: number;
}

/** The link under a column of a line, ignoring images and embeds. */
export function linkAt(line: string, column: number): EditorLink | null {
  return linkRangeAt(line, column)?.link ?? null;
}

export function linkRangeAt(line: string, column: number): LinkRange | null {
  const range = (match: RegExpMatchArray, link: EditorLink): LinkRange => ({
    link,
    from: match.index ?? 0,
    to: (match.index ?? 0) + match[0].length,
  });
  const inside = (match: RegExpMatchArray) => {
    const start = match.index ?? 0;
    return column >= start && column <= start + match[0].length;
  };
  for (const match of line.matchAll(MARKDOWN_LINK)) {
    if (!inside(match)) continue;
    if (match[1]) return null;
    const href = bareDestination(match[3] ?? "");
    if (/^[a-z][a-z0-9+.-]*:/i.test(href)) {
      return /^https?:/i.test(href)
        ? range(match, { kind: "url", target: href })
        : null;
    }
    return href.startsWith("#")
      ? null
      : range(match, { kind: "path", target: href });
  }
  for (const match of line.matchAll(WIKI_LINK)) {
    if (!inside(match)) continue;
    if (match[1]) return null;
    const { note, heading } = wikiLinkParts(match[2]);
    const target = note + heading;
    return target ? range(match, { kind: "wiki", target }) : null;
  }
  for (const match of line.matchAll(BARE_URL)) {
    if (inside(match)) return range(match, { kind: "url", target: match[0] });
  }
  for (const place of tagPlaces(line))
    if (column >= place.from - 1 && column <= place.to)
      return {
        link: { kind: "tag", target: place.tag },
        from: place.from - 1,
        to: place.to,
      };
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
    linkOpener.of(open),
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

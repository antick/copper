import { ensureSyntaxTree } from "@codemirror/language";
import { type Range, RangeSetBuilder } from "@codemirror/state";
import type { EditorView, ViewUpdate } from "@codemirror/view";
import { Decoration, type DecorationSet, ViewPlugin } from "@codemirror/view";
import {
  fenceBlocksOf,
  isPosInFence,
} from "@/features/editor/extensions/fence-blocks";
import { ImageWidget } from "@/features/editor/image-widget";
import { wikiLinkParts } from "../../../shared/note-links";
import { IMAGE_FILE } from "../../../shared/note-syntax";

const LOOKAHEAD = 2_000;
const IMAGE_RE = /!\[([^\]]*)\]\(([^)]+)\)/g;
const WIKI_RE = /\[\[([^\]]+)\]\]/g;

function buildViewportDecorations(view: EditorView): DecorationSet {
  const ranges: Range<Decoration>[] = [];
  const docLength = view.state.doc.length;
  const fences = fenceBlocksOf(view.state);
  const visibleRanges =
    view.visibleRanges.length > 0
      ? view.visibleRanges
      : [{ from: 0, to: Math.min(docLength, 8_000) }];

  // Text on both sides of a hidden part is looked at twice.
  const seen = new Set<number>();
  for (const visible of visibleRanges) {
    const from = Math.max(0, visible.from - LOOKAHEAD);
    const to = Math.min(docLength, visible.to + LOOKAHEAD);
    const text = view.state.sliceDoc(from, to);
    const tree = ensureSyntaxTree(view.state, to, 50);
    // Code shows its characters. It never offers to load an image.
    const inCode = (pos: number) => {
      for (let node = tree?.resolveInner(pos, 1); node; ) {
        if (node.name === "InlineCode") return true;
        if (!node.parent) break;
        node = node.parent;
      }
      return isPosInFence(view.state.doc, pos, fences);
    };

    IMAGE_RE.lastIndex = 0;
    for (const match of text.matchAll(IMAGE_RE)) {
      const start = from + (match.index ?? 0);
      const end = start + match[0].length;
      if (seen.has(start) || inCode(start)) {
        continue;
      }
      seen.add(start);
      ranges.push(
        Decoration.widget({
          widget: new ImageWidget(match[2] ?? "", match[1] ?? ""),
          side: 1,
        }).range(end),
      );
    }

    WIKI_RE.lastIndex = 0;
    for (const match of text.matchAll(WIKI_RE)) {
      const start = from + (match.index ?? 0);
      const end = start + match[0].length;
      if (seen.has(start) || isPosInFence(view.state.doc, start, fences)) {
        continue;
      }
      seen.add(start);
      const { note, label } = wikiLinkParts(match[1]);
      if (text[(match.index ?? 0) - 1] === "!" && IMAGE_FILE.test(note))
        ranges.push(
          Decoration.widget({
            widget: new ImageWidget(
              encodeURI(note),
              label?.trim()
                ? `${note.split("/").at(-1)}|${label.trim()}`
                : note,
            ),
            side: 1,
          }).range(end),
        );
      ranges.push(
        Decoration.mark({ class: "cm-copper-wiki" }).range(start, end),
      );
    }
  }

  ranges.sort(
    (a, b) => a.from - b.from || a.value.startSide - b.value.startSide,
  );
  const builder = new RangeSetBuilder<Decoration>();
  for (const range of ranges) {
    builder.add(range.from, range.to, range.value);
  }
  return builder.finish();
}

export const viewportWidgets = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;

    constructor(view: EditorView) {
      this.decorations = buildViewportDecorations(view);
    }

    update(update: ViewUpdate) {
      if (update.docChanged || update.viewportChanged) {
        this.decorations = buildViewportDecorations(update.view);
      }
    }
  },
  {
    decorations: (plugin) => plugin.decorations,
  },
);

import { ensureSyntaxTree, syntaxTree } from "@codemirror/language";
import { type EditorState, Prec } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import {
  fenceBlocksOf,
  isPosInFence,
} from "@/features/editor/extensions/fence-blocks";
import { MARKDOWN_COPY } from "@/features/editor/extensions/formatted-copy";
import { htmlToMarkdown } from "@/features/editor/extensions/html-to-markdown";
import { findLiveBlocks } from "@/features/editor/extensions/live-blocks";
import { frontmatterEnd } from "@/features/editor/extensions/live-preview-decorations";
import { PASTE_PLAIN_KEY } from "@/features/editor/markdown-format";
import { inlineFormulas } from "@/features/formulas/formula";
import { copper } from "@/lib/copper";

/** Code and properties take text as it is. */
function wantsPlainText(state: EditorState): boolean {
  const { from } = state.selection.main;
  if (from <= frontmatterEnd(state.doc)) return true;
  if (isPosInFence(state.doc, from, fenceBlocksOf(state))) return true;
  const node = syntaxTree(state).resolveInner(from, -1);
  return node.name === "InlineCode" && from < node.to;
}

/** Text that is a link, an address or a formula, or a part of one. */
const LINKED =
  /!?\[\[[^[\]]+\]\]|(?:https?:\/\/|www\.)\S+|\$\$(?:[^$]|\$(?!\$))+\$\$/gi;
const LINK_NODES = new Set(["Link", "Image", "Autolink", "LinkReference"]);

/** Whether a link would break what the selected words of a line belong to. */
function isPartOfMore(state: EditorState, from: number, to: number): boolean {
  let part = false;
  (ensureSyntaxTree(state, to, 200) ?? syntaxTree(state)).iterate({
    from,
    to,
    enter({ name, from: start, to: end }) {
      if (LINK_NODES.has(name)) part ||= start < to && end > from;
      // Words with a tag of their own can be a link, but a tag can't hold one.
      if (/^HTML|^Comment/.test(name)) part ||= start < from && end > to;
    },
  });
  const line = state.doc.lineAt(from);
  return (
    part ||
    [
      ...[...line.text.matchAll(LINKED)].map((match) => ({
        from: match.index,
        to: match.index + match[0].length,
      })),
      ...inlineFormulas(line.text),
    ].some(
      (item) => item.from < to - line.from && item.to > from - line.from,
    ) ||
    findLiveBlocks(state).some(
      (block) => block.kind === "formula" && block.from < to && block.to > from,
    )
  );
}

/** Makes a link of selected words when an address is pasted over them. */
function linkSelection(view: EditorView, pasted: string): boolean {
  const address = pasted.trim();
  const { state } = view;
  const { from, to } = state.selection.main;
  const words = state.sliceDoc(from, to);
  if (
    !/^https?:\/\/[^\s<>]+$/i.test(address) ||
    !words.trim() ||
    /[\n[\]]/.test(words) ||
    state.selection.ranges.length > 1 ||
    wantsPlainText(state) ||
    // A new address takes the place of an old one.
    isPartOfMore(state, from, to)
  )
    return false;
  const target = /[()]/.test(address) ? `<${address}>` : address;
  view.dispatch({
    changes: { from, to, insert: `[${words}](${target})` },
    selection: { anchor: from + words.length + target.length + 4 },
    userEvent: "input.paste",
    scrollIntoView: true,
  });
  return true;
}

/**
 * Pastes images as files and formatted text as Markdown. Everything else, and
 * Paste as plain text, keeps the editor's own paste.
 */
export function richPaste(onImages?: (images: File[]) => void) {
  return [
    Prec.high(
      keymap.of([
        {
          key: PASTE_PLAIN_KEY,
          run: (view) => {
            // The standalone viewer leaves this to the system menu.
            if (view.state.readOnly || window.viewer) return false;
            void copper.system.editSelection("paste-plain");
            return true;
          },
        },
      ]),
    ),
    EditorView.domEventHandlers({
      paste(event, view) {
        const data = event.clipboardData;
        if (!data || view.state.readOnly) return false;
        const text = data.getData("text/plain");
        const images = [...data.files].filter((file) =>
          file.type.startsWith("image/"),
        );
        // Office apps add a picture of copied text, so text comes first.
        if (images.length && !text.trim() && onImages) {
          event.preventDefault();
          onImages(images);
          return true;
        }
        if (linkSelection(view, text)) {
          event.preventDefault();
          return true;
        }
        const html = data.getData("text/html");
        if (
          !html ||
          // Copper put the Markdown itself beside the formatted text.
          data.types.includes(MARKDOWN_COPY) ||
          data.types.includes("vscode-editor-data") ||
          wantsPlainText(view.state)
        )
          return false;
        const markdown = htmlToMarkdown(html);
        if (!markdown) return false;
        event.preventDefault();
        view.dispatch(view.state.replaceSelection(markdown), {
          userEvent: "input.paste",
          scrollIntoView: true,
        });
        return true;
      },
    }),
  ];
}

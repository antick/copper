import { syntaxTree } from "@codemirror/language";
import { type EditorState, Prec } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import {
  fenceBlocksOf,
  isPosInFence,
} from "@/features/editor/extensions/fence-blocks";
import { MARKDOWN_COPY } from "@/features/editor/extensions/formatted-copy";
import { htmlToMarkdown } from "@/features/editor/extensions/html-to-markdown";
import { frontmatterEnd } from "@/features/editor/extensions/live-preview-decorations";
import { PASTE_PLAIN_KEY } from "@/features/editor/markdown-format";
import { copper } from "@/lib/copper";

/** Code and properties take text as it is. */
function wantsPlainText(state: EditorState): boolean {
  const { from } = state.selection.main;
  if (from <= frontmatterEnd(state.doc)) return true;
  if (isPosInFence(state.doc, from, fenceBlocksOf(state))) return true;
  const node = syntaxTree(state).resolveInner(from, -1);
  return node.name === "InlineCode" && from < node.to;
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

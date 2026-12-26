import { Prec } from "@codemirror/state";
import { EditorView } from "@codemirror/view";

/** Says that the text beside it is Markdown from Copper. */
export const MARKDOWN_COPY = "text/x-copper-markdown";

type Render = (source: string) => string;
let render: Render | undefined;

/** The renderer is large, so it loads before the first copy needs it. */
export function prepareFormattedCopy() {
  if (!render)
    void import("@/reader/clipboard-html").then((module) => {
      render = module.clipboardHtml;
    });
}

/** Puts formatted text beside the Markdown, for apps that take it. */
export const formattedCopy = Prec.high(
  EditorView.domEventHandlers({
    focusin() {
      prepareFormattedCopy();
      return false;
    },
    copy: (event, view) => copy(event, view, false),
    cut: (event, view) => copy(event, view, true),
  }),
);

function copy(event: ClipboardEvent, view: EditorView, cut: boolean) {
  const data = event.clipboardData;
  const { selection } = view.state;
  // A cell of a table and an empty selection keep their own copy.
  if (
    !data ||
    !render ||
    selection.main.empty ||
    selection.ranges.length > 1 ||
    // The browser names the line that was selected, not the editor.
    (event.target as Element).closest?.("[contenteditable]") !== view.contentDOM
  )
    return false;
  const { from, to } = selection.main;
  const source = view.state.sliceDoc(from, to);
  let html: string;
  try {
    html = render(source);
  } catch {
    return false;
  }
  event.preventDefault();
  data.setData("text/plain", source);
  data.setData("text/html", html);
  data.setData(MARKDOWN_COPY, "1");
  if (cut && !view.state.readOnly)
    view.dispatch({
      changes: { from, to },
      scrollIntoView: true,
      userEvent: "delete.cut",
    });
  return true;
}

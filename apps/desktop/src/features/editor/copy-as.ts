import type { EditorView } from "@codemirror/view";
import { showNotice } from "@/components/shell/notice";
import { takeMathSource } from "@/lib/math-source";
import { messageOf } from "@/lib/message-of";

export type CopyForm = "markdown" | "plain" | "html";
const NAMES: Record<CopyForm, string> = {
  markdown: "Markdown",
  plain: "plain text",
  html: "HTML",
};

/** Copies the selection, or the whole note, in the form another app needs. */
export function copyAs(view: EditorView, form: CopyForm) {
  const { state } = view;
  const { from, to, empty } = state.selection.main;
  const source = empty ? state.doc.toString() : state.sliceDoc(from, to);
  void (async () => {
    let text = source;
    if (form !== "markdown") {
      const { clipboardHtml } = await import("@/reader/clipboard-html");
      const html = clipboardHtml(source);
      text = form === "html" ? html : plainText(html);
    }
    await navigator.clipboard.writeText(text);
    showNotice({
      text: `Copied ${empty ? "the note" : "the selection"} as ${NAMES[form]}.`,
    });
  })().catch((cause: unknown) =>
    showNotice({ text: `Couldn’t copy: ${messageOf(cause)}` }),
  );
}

const BLOCKS = "p,h1,h2,h3,h4,h5,h6,pre,blockquote,table,hr,ul,ol";
const PARTS = `${BLOCKS},li,thead,tbody,tr,th,td,br,div,section`;

/** Takes out line breaks that only stand between two elements. */
function withoutGaps(root: HTMLElement) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const texts: Text[] = [];
  while (walker.nextNode()) texts.push(walker.currentNode as Text);
  const isPart = (node: Node | null) =>
    !node || (node instanceof Element && node.matches(PARTS));
  for (const text of texts) {
    if (text.parentElement?.closest("pre") || !/^\s*\n/.test(text.data))
      continue;
    if (text.previousSibling?.nodeName === "BR")
      text.data = text.data.trimStart();
    else if (
      !text.data.trim() &&
      (isPart(text.previousSibling) || isPart(text.nextSibling))
    )
      text.remove();
  }
}

/** The words of rendered text, with its lines, lists and cells apart. */
export function plainText(html: string): string {
  const root = new DOMParser().parseFromString(html, "text/html").body;
  withoutGaps(root);
  // A formula has a drawn form too, which says nothing as text.
  for (const math of root.querySelectorAll("math")) {
    const source = takeMathSource(math);
    // The number of a formula can follow it.
    if (source)
      math.replaceWith(source + (math.hasAttribute("display") ? " " : ""));
  }
  for (const row of root.querySelectorAll("tr"))
    row.replaceWith(
      `${[...row.cells].map((cell) => cell.textContent?.trim()).join("\t")}\n`,
    );
  for (const line of root.querySelectorAll("br")) line.replaceWith("\n");
  for (const block of root.querySelectorAll(BLOCKS)) block.append("\n\n");
  for (const item of [...root.querySelectorAll("li")].reverse()) {
    const list = item.parentElement;
    const number =
      list?.tagName === "OL"
        ? `${[...list.children].indexOf(item) + Number(list.getAttribute("start") ?? 1)}. `
        : "- ";
    const lines = (item.textContent ?? "").trim().split(/\n+/);
    item.replaceWith(`\n${number}${lines.join("\n  ")}`);
  }
  return (root.textContent ?? "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

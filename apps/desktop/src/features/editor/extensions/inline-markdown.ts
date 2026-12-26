import { journalParser } from "../../../../shared/journal";
import { bareDestination } from "../../../../shared/vault-links";

type SyntaxNode = ReturnType<typeof journalParser.parse>["topNode"];

const ELEMENTS: Record<string, string> = {
  StrongEmphasis: "strong",
  Emphasis: "em",
  Strikethrough: "s",
  InlineCode: "code",
};
const MARKS = /Mark$|^(LinkTitle|LinkLabel)$/;

function append(parent: Node, source: string, node: SyntaxNode) {
  let at = node.from;
  const text = (to: number) => {
    if (to > at) parent.appendChild(new Text(source.slice(at, to)));
  };
  for (let child = node.firstChild; child; child = child.nextSibling) {
    text(child.from);
    at = child.to;
    if (MARKS.test(child.name)) continue;
    if (child.name === "Escape") {
      parent.appendChild(new Text(source.slice(child.from + 1, child.to)));
      continue;
    }
    if (child.name === "WikiLink") {
      const [target = "", label] = source
        .slice(child.from + 2, child.to - 2)
        .split("|");
      const link = document.createElement("span");
      link.className = "cm-copper-wiki";
      link.dataset.wiki = target.trim();
      link.textContent = (label ?? target).trim();
      parent.appendChild(link);
      continue;
    }
    if (child.name === "Link") {
      const url = child.getChild("URL");
      const link = document.createElement("span");
      link.className = "cm-copper-link";
      if (url)
        link.dataset.href = bareDestination(source.slice(url.from, url.to));
      append(link, source, child);
      parent.appendChild(link);
      continue;
    }
    if (child.name === "URL") {
      // The address of a link is not part of its text.
      if (node.name === "Link" || node.name === "Image") continue;
      const link = document.createElement("span");
      link.className = "cm-copper-link";
      link.dataset.href = source.slice(child.from, child.to);
      link.textContent = source.slice(child.from, child.to);
      parent.appendChild(link);
      continue;
    }
    const name = ELEMENTS[child.name];
    if (!name) {
      append(parent, source, child);
      continue;
    }
    const element = document.createElement(name);
    append(element, source, child);
    parent.appendChild(element);
  }
  text(node.to);
}

/** Draws one line of Markdown. All text goes in as text, never as HTML. */
export function inlineMarkdown(source: string): DocumentFragment {
  const fragment = document.createDocumentFragment();
  // A letter in front keeps text such as "- 5" from becoming a list.
  const text = `x${source}`;
  append(fragment, text, journalParser.parse(text).topNode);
  const first = fragment.firstChild;
  if (first?.nodeType === Node.TEXT_NODE)
    first.textContent = (first.textContent ?? "").slice(1);
  return fragment;
}

import type { MarkdownIt } from "markdown-it";

const reference = /\\(?:eqref|ref)\{([\w:.-]+)\}/g;

/** Only strip labels from display math tokens. Fences and inline code stay literal. */
export function equationLabels(tokens: ReturnType<MarkdownIt["parse"]>) {
  const labels: string[] = [];
  for (const token of tokens) {
    if (token.type === "math_block") {
      const label = /\\label\{([\w:.-]+)\}/.exec(token.content);
      if (label) token.content = token.content.replace(label[0], "");
      labels.push(label?.[1] ?? "");
    }
    for (const child of token.children ?? []) {
      if (
        child.type === "math_inline" &&
        /^\\(?:eqref|ref)\{[\w:.-]+\}$/.test(child.content)
      )
        child.type = "text";
    }
  }
  return labels;
}

export function numberEquations(
  fragment: DocumentFragment,
  labels: string[],
  ids: Set<string>,
) {
  if (!labels.length) return;
  const equations = new Map<string, HTMLParagraphElement | null>();
  fragment
    .querySelectorAll<HTMLParagraphElement>("p.katex-block")
    .forEach((node, i) => {
      const label = labels[i];
      let id = `equation-${i + 1}`;
      while (ids.has(id)) id += "-";
      node.id = id;
      const number = document.createElement("span");
      number.className = "equation-number";
      number.textContent = `(${i + 1})`;
      node.append(number);
      if (label) equations.set(label, equations.has(label) ? null : node);
    });
  const walker = document.createTreeWalker(fragment, NodeFilter.SHOW_TEXT);
  const candidates: Text[] = [];
  while (walker.nextNode()) {
    const text = walker.currentNode as Text;
    if (
      text.data.includes("\\") &&
      !text.parentElement?.closest("code,pre,a,.katex,.katex-block")
    )
      candidates.push(text);
  }
  for (const text of candidates) {
    let start = 0;
    for (const match of text.data.matchAll(reference)) {
      const equation = equations.get(match[1]);
      if (!equation) continue;
      const link = document.createElement("a");
      link.href = `#${equation.id}`;
      link.className = "equation-ref";
      link.textContent = equation.lastElementChild?.textContent ?? "";
      link.setAttribute("aria-label", `Jump to equation ${link.textContent}`);
      text.before(text.data.slice(start, match.index), link);
      start = match.index + match[0].length;
    }
    if (start) text.deleteData(0, start);
  }
}

/** Keep peeks outside the article so they never become part of a copy. */
export function equationPeeks(root: HTMLElement) {
  const targets = new Map(
    [...root.querySelectorAll(".katex-block")].map((node) => [node.id, node]),
  );
  const peek = document.createElement("div");
  peek.className = "equation-peek";
  peek.setAttribute("aria-hidden", "true");
  const hide = () => peek.remove();
  for (const ref of root.querySelectorAll<HTMLAnchorElement>(
    "a.equation-ref",
  )) {
    const target = targets.get(ref.hash.slice(1));
    if (!target) continue;
    const show = () => {
      const rect = ref.getBoundingClientRect();
      peek.replaceChildren(
        ...[...target.childNodes].map((node) => node.cloneNode(true)),
      );
      root.after(peek);
      peek.style.left = `${Math.max(0, Math.min(rect.left, window.innerWidth - peek.offsetWidth))}px`;
      peek.style.top = `${rect.bottom + peek.offsetHeight + 6 < window.innerHeight ? rect.bottom + 6 : Math.max(0, rect.top - peek.offsetHeight - 6)}px`;
    };
    ref.onmouseenter = ref.onfocus = show;
    ref.onmouseleave = ref.onblur = hide;
    ref.addEventListener("click", hide);
    ref.onkeydown = (event) => {
      if (event.key === "Escape") hide();
    };
  }
  return hide;
}

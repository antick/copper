/** Finds text in a rendered document, ignoring case and accents. */

const BLOCKS =
  "p,li,h1,h2,h3,h4,h5,h6,td,th,pre,blockquote,div,section,figure,figcaption,dt,dd,summary";
const SKIP =
  "button,.diagram-source[hidden],.katex-mathml,.reader-lines,.equation-peek,[data-copy-skip],[aria-hidden='true']:not(.katex-html)";

/** Text whose spaces all show. Elsewhere a page shows several as one. */
const KEEPS_SPACES = "pre,.calc-line";

/** Lower case without accents, with the place of each letter in the text. */
function fold(text: string, keepSpaces: boolean) {
  let folded = "";
  const at: number[] = [];
  let index = 0;
  for (const letter of text) {
    const plain = letter.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
    // Line breaks in the source read as one space.
    const space = /\s/.test(plain);
    if (space && !keepSpaces && folded.endsWith(" ")) {
      index += letter.length;
      continue;
    }
    for (const part of space ? " " : plain) {
      folded += part;
      for (let unit = 0; unit < part.length; unit++) at.push(index);
    }
    index += letter.length;
  }
  at.push(index);
  return { folded, at };
}

export function findMatches(root: HTMLElement, query: string): Range[] {
  if (!query.trim()) return [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let block: Element | null = null;
  let nodes: { node: Text; from: number }[] = [];
  let text = "";
  const found: Range[] = [];

  const flush = () => {
    if (text.length) {
      const keepSpaces = Boolean(block?.closest(KEEPS_SPACES));
      const term = fold(query, keepSpaces).folded;
      const { folded, at } = fold(text, keepSpaces);
      const place = (offset: number, end: boolean) => {
        let entry = nodes[0];
        for (const next of nodes)
          if (end ? next.from < offset : next.from <= offset) entry = next;
        return [entry.node, offset - entry.from] as const;
      };
      for (
        let start = folded.indexOf(term);
        start >= 0;
        start = folded.indexOf(term, start + term.length)
      ) {
        const range = document.createRange();
        range.setStart(...place(at[start], false));
        range.setEnd(...place(at[start + term.length], true));
        found.push(range);
      }
    }
    nodes = [];
    text = "";
  };

  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    const parent = node.parentElement;
    if (!parent || !node.data || parent.closest(SKIP)) continue;
    // A match never runs from one paragraph or cell into the next.
    const owner = parent.closest(BLOCKS);
    if (owner !== block) flush();
    block = owner;
    nodes.push({ node, from: text.length });
    text += node.data;
  }
  flush();
  return found;
}

const NAMES = { all: "copper-find", current: "copper-find-current" };
interface Registry {
  set(name: string, highlight: unknown): void;
  delete(name: string): void;
}

/** Marks matches without changing the document. One reader finds at a time. */
export function markMatches(ranges: Range[], current: number) {
  const registry = (globalThis.CSS as { highlights?: Registry } | undefined)
    ?.highlights;
  const Marked = (
    globalThis as { Highlight?: new (...ranges: Range[]) => unknown }
  ).Highlight;
  if (!registry || !Marked) return;
  registry.delete(NAMES.all);
  registry.delete(NAMES.current);
  if (!ranges.length) return;
  registry.set(NAMES.all, new Marked(...ranges));
  const now = ranges[current];
  if (now) registry.set(NAMES.current, new Marked(now));
}

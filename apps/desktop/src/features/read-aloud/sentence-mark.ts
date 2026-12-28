/** Marks the sentence that is read, in an editor and in the reading view. */
import { StateEffect, StateField } from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView } from "@codemirror/view";
import { type Sentence, WORD } from "@/features/read-aloud/sentences";

export const READ_ALOUD_HIGHLIGHT = "copper-read-aloud";

const setMark = StateEffect.define<{ from: number; to: number } | null>();
const mark = Decoration.mark({ class: "copper-read-sentence" });
const markField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(marks, transaction) {
    let next = marks.map(transaction.changes);
    for (const effect of transaction.effects)
      if (effect.is(setMark))
        next = effect.value
          ? Decoration.set(mark.range(effect.value.from, effect.value.to))
          : Decoration.none;
    return next;
  },
  provide: (field) => EditorView.decorations.from(field),
});

/** Room that the player takes at the bottom. */
const PLAYER = 90;

/** Whether a rectangle shows in its scrolling element, above the player. */
const inView = (rect: { top: number; bottom: number }, scroll: Element) => {
  const frame = scroll.getBoundingClientRect();
  return rect.bottom > frame.top && rect.bottom < frame.bottom - PLAYER;
};

export function markInEditor(
  view: EditorView,
  sentence: Sentence | undefined,
  follow: boolean,
) {
  const length = view.state.doc.length;
  const range =
    sentence && sentence.from < sentence.to && sentence.to <= length
      ? { from: sentence.from, to: sentence.to }
      : null;
  const known = view.state.field(markField, false) !== undefined;
  if (!known && !range) return;
  view.dispatch({
    effects: [
      ...(known ? [] : [StateEffect.appendConfig.of(markField)]),
      setMark.of(range),
      ...(range && follow
        ? [
            EditorView.scrollIntoView(range.from, {
              y: "nearest",
              yMargin: PLAYER,
            }),
          ]
        : []),
    ],
  });
}

/** Whether the sentence marked last is on screen, so the view should follow. */
export function editorFollows(view: EditorView): boolean {
  const marks = view.state.field(markField, false)?.iter();
  // Without a mark there is no place, only a very large number.
  const at = marks?.value ? view.coordsAtPos(marks.from) : null;
  return Boolean(at && inView(at, view.scrollDOM));
}

/** What is not part of the text that is read. */
const SILENT = "button, .katex, pre, sup.footnote-ref, .sr-only";

/** Larger parts that differ take too long to compare. */
const MOST = 4_000_000;

/**
 * The place of each spoken word among the drawn ones, or -1. The page also
 * shows words that are not read, such as addresses and dates of to-dos.
 */
function placesOf(spoken: readonly string[], drawn: readonly string[]) {
  const places = new Array<number>(spoken.length).fill(-1);
  for (let at = 0; at + spoken.length <= drawn.length; at++)
    if (spoken.every((word, index) => word === drawn[at + index]))
      return places.map((_, index) => at + index);
  let top = 0;
  while (top < spoken.length && spoken[top] === drawn[top]) {
    places[top] = top;
    top++;
  }
  let end = spoken.length;
  let drawnEnd = drawn.length;
  while (end > top && drawnEnd > top && spoken[end - 1] === drawn[drawnEnd - 1])
    places[--end] = --drawnEnd;
  const height = end - top;
  const width = drawnEnd - top;
  if (height * width > MOST) return places;
  // How many words the rest of both has in common, from each pair of places.
  const common = new Uint16Array((height + 1) * (width + 1));
  const at = (row: number, column: number) => row * (width + 1) + column;
  for (let row = height - 1; row >= 0; row--)
    for (let column = width - 1; column >= 0; column--)
      common[at(row, column)] =
        spoken[top + row] === drawn[top + column]
          ? common[at(row + 1, column + 1)] + 1
          : Math.max(common[at(row + 1, column)], common[at(row, column + 1)]);
  for (let row = 0, column = 0; row < height && column < width; )
    if (spoken[top + row] === drawn[top + column])
      places[top + row++] = top + column++;
    else if (common[at(row + 1, column)] >= common[at(row, column + 1)]) row++;
    else column++;
  return places;
}

/** The words of a sentence in a drawn block, whatever marks are between them. */
export function sentenceRange(
  root: ParentNode,
  { line, words, first, count }: Omit<Sentence, "from" | "to" | "text">,
): Range | null {
  const holds = (block: HTMLElement) =>
    Number(block.dataset.sourceStart) <= line &&
    Number(block.dataset.sourceEnd) >= line;
  const found = [...root.querySelectorAll<HTMLElement>("[data-source-start]")]
    .filter(holds)
    .reverse();
  for (const block of found) {
    let text = "";
    const nodes: { node: Text; from: number }[] = [];
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.parentElement?.closest(SILENT)) continue;
      nodes.push({ node: node as Text, from: text.length });
      text += node.nodeValue ?? "";
    }
    const drawn = [...text.matchAll(WORD)];
    const own = placesOf(
      words,
      drawn.map(([word]) => word),
    )
      .slice(first, first + count)
      .filter((place) => place >= 0);
    const from = drawn[own[0]];
    const to = drawn[own[own.length - 1]];
    // A few words in common do not make it the same text.
    if (!from || !to || own.length * 2 < count) continue;
    const range = document.createRange();
    const spot = (place: number): [Text, number] => {
      const before = nodes.filter((part) => part.from <= place);
      const { node, from: start } = before[before.length - 1];
      return [node, place - start];
    };
    range.setStart(...spot(from.index));
    const [node, last] = spot(to.index + to[0].length - 1);
    range.setEnd(node, last + 1);
    return range;
  }
  return null;
}

interface Registry {
  set(name: string, highlight: unknown): void;
  delete(name: string): void;
}
const registry = () =>
  (globalThis.CSS as { highlights?: Registry } | undefined)?.highlights;

let last: Range | null = null;
/** The note that has the mark. Only one is read at a time. */
let holder: unknown;
export function markInReader(
  owner: unknown,
  scroll: HTMLElement | null,
  sentence: Sentence | undefined,
) {
  const mine = holder === owner;
  // The mark is in another note, which has nothing to do with this one.
  if (!sentence && !mine) return;
  holder = sentence ? owner : undefined;
  const before = mine ? last : null;
  last = scroll && sentence ? sentenceRange(scroll, sentence) : null;
  const HighlightClass = (
    globalThis as { Highlight?: new (range: Range) => unknown }
  ).Highlight;
  if (!last || !HighlightClass) registry()?.delete(READ_ALOUD_HIGHLIGHT);
  else registry()?.set(READ_ALOUD_HIGHLIGHT, new HighlightClass(last));
  if (!last || !scroll) return;
  const rect = last.getBoundingClientRect?.();
  if (!rect || inView(rect, scroll)) return;
  // Someone who looks at another part of the page stays there.
  if (
    before?.startContainer.isConnected &&
    !nearView(before.getBoundingClientRect(), scroll)
  )
    return;
  scroll.scrollTop +=
    rect.top - scroll.getBoundingClientRect().top - scroll.clientHeight / 3;
}

const nearView = (rect: DOMRect, scroll: HTMLElement) =>
  inView({ top: rect.top - 80, bottom: rect.bottom - 80 }, scroll);

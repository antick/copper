/** Marks the sentence that is read, in an editor and in the reading view. */
import { StateEffect, StateField } from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView } from "@codemirror/view";
import {
  LETTER,
  lettersOf,
  type Sentence,
} from "@/features/read-aloud/sentences";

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

/** The words of a sentence in a drawn block, whatever marks are between them. */
export function sentenceRange(
  root: ParentNode,
  { line, text, before }: Pick<Sentence, "line" | "text" | "before">,
): Range | null {
  const holds = (block: HTMLElement) =>
    Number(block.dataset.sourceStart) <= line &&
    Number(block.dataset.sourceEnd) >= line;
  const found = [...root.querySelectorAll<HTMLElement>("[data-source-start]")]
    .filter(holds)
    .reverse();
  const wanted = lettersOf(text);
  for (const block of found) {
    let letters = "";
    const places: { node: Text; at: number }[] = [];
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.parentElement?.closest(SILENT)) continue;
      const value = node.nodeValue ?? "";
      let at = 0;
      for (const sign of value) {
        if (LETTER.test(sign)) {
          letters += sign;
          // One place for each unit, as `indexOf` counts them.
          for (let unit = 0; unit < sign.length; unit++)
            places.push({ node: node as Text, at: at + unit });
        }
        at += sign.length;
      }
    }
    if (!wanted) continue;
    // The same letters can stand in the paragraph more than once.
    let start = letters.indexOf(wanted);
    for (let next = start; next >= 0; next = letters.indexOf(wanted, next + 1))
      if (Math.abs(next - before) < Math.abs(start - before)) start = next;
    if (start < 0) continue;
    const from = places[start];
    const to = places[start + wanted.length - 1];
    const range = document.createRange();
    range.setStart(from.node, from.at);
    range.setEnd(to.node, to.at + 1);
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
export function markInReader(
  scroll: HTMLElement | null,
  sentence: Sentence | undefined,
) {
  const before = last;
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

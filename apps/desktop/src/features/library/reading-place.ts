/**
 * How far the user got in clipped pages, and when they last read an item. It
 * stays on this computer, because a place that changes all the time does not
 * belong in a synced file. The page of a PDF is in `pdf-last-page`.
 */
import { EditorView } from "@codemirror/view";

export interface ReadingPlace {
  /** From 0 to 1. */
  part: number;
  /** One-based line of the file at the top of the window. */
  line: number;
  /** When it was last read. */
  when: number;
}

/** The reading view keeps its own scroll position under `read:`. */
const prefix = (vaultId: string) => `reading-place:${vaultId}:`;

export function readingPlace(
  vaultId: string,
  path: string,
): ReadingPlace | null {
  try {
    const saved = JSON.parse(
      localStorage.getItem(prefix(vaultId) + path) ?? "null",
    ) as Partial<ReadingPlace> | null;
    const number = (value: unknown, least: number) =>
      Math.max(least, Number.isFinite(value) ? Number(value) : least);
    return saved && typeof saved === "object"
      ? {
          part: Math.min(1, number(saved.part, 0)),
          line: Math.round(number(saved.line, 1)),
          when: number(saved.when, 0),
        }
      : null;
  } catch {
    return null;
  }
}

export function saveReadingPlace(
  vaultId: string,
  path: string,
  place: Partial<ReadingPlace>,
) {
  try {
    localStorage.setItem(
      prefix(vaultId) + path,
      JSON.stringify({
        part: 0,
        line: 1,
        ...readingPlace(vaultId, path),
        ...place,
        when: Date.now(),
      }),
    );
  } catch {
    // Storage can be full or disabled; the place is only a convenience.
  }
}

/** Lets a file start again, also in the reading view. */
export function forgetReadingPlace(vaultId: string, path: string) {
  try {
    localStorage.removeItem(prefix(vaultId) + path);
    localStorage.removeItem(`read:${vaultId}:${path}`);
  } catch {
    // Without storage there is no place.
  }
}

/** Follows a file, or a folder of them, that was renamed or moved. */
export function renameReadingPlaces(vaultId: string, from: string, to: string) {
  try {
    const start = prefix(vaultId);
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(start)) continue;
      const path = key.slice(start.length);
      if (path !== from && !path.startsWith(`${from}/`)) continue;
      const place = localStorage.getItem(key);
      localStorage.removeItem(key);
      if (place)
        localStorage.setItem(start + to + path.slice(from.length), place);
    }
  } catch {
    // Without storage there is nothing to follow.
  }
}

const blocks = (scroll: HTMLElement) => [
  ...scroll.querySelectorAll<HTMLElement>("[data-source-start]"),
];

/** The place at the top of an editor or a reader. */
export function placeIn(
  scroll: HTMLElement,
): Pick<ReadingPlace, "part" | "line"> {
  const room = scroll.scrollHeight - scroll.clientHeight;
  const part = room > 0 ? Math.min(1, scroll.scrollTop / room) : 1;
  const view = EditorView.findFromDOM(scroll);
  if (view) {
    const top = view.lineBlockAtHeight(
      Math.max(0, scroll.scrollTop - view.documentPadding.top),
    );
    return { part, line: view.state.doc.lineAt(top.from).number };
  }
  const edge = scroll.getBoundingClientRect().top;
  const first = blocks(scroll).find(
    (block) => block.getBoundingClientRect().bottom > edge + 1,
  );
  return { part, line: Number(first?.dataset.sourceStart) || 1 };
}

export function showPlace(scroll: HTMLElement, line: number) {
  const view = EditorView.findFromDOM(scroll);
  if (view) {
    const { doc } = view.state;
    view.dispatch({
      effects: EditorView.scrollIntoView(
        doc.line(Math.min(line, doc.lines)).from,
        { y: "start" },
      ),
    });
    return;
  }
  blocks(scroll)
    .reverse()
    .find((block) => Number(block.dataset.sourceStart) <= line)
    ?.scrollIntoView({ block: "start" });
}

/** Views of notes by Vault and path, and those whose place is kept. */
const open = new Map<string, HTMLElement>();
const kept = new Set<string>();
const keyOf = (vaultId: string, path: string) =>
  JSON.stringify([vaultId, path]);
/** A quick scroll writes its place once. */
const SAVE_MS = 300;

/** Called by every editor and reader for its scrolling element. */
export function followReading(
  vaultId: string,
  path: string,
  scroll: HTMLElement,
) {
  const key = keyOf(vaultId, path);
  let timer: number | undefined;
  const save = () => {
    window.clearTimeout(timer);
    timer = undefined;
    if (kept.has(key) && scroll.clientHeight)
      saveReadingPlace(vaultId, path, placeIn(scroll));
  };
  const onScroll = () => {
    if (kept.has(key)) timer ??= window.setTimeout(save, SAVE_MS);
  };
  open.set(key, scroll);
  if (kept.has(key)) goBack(vaultId, path);
  scroll.addEventListener("scroll", onScroll, { passive: true });
  return () => {
    scroll.removeEventListener("scroll", onScroll);
    if (timer !== undefined) window.clearTimeout(timer);
    if (open.get(key) === scroll) open.delete(key);
  };
}

/** Shows where the user stopped, unless something else was asked for. */
function goBack(vaultId: string, path: string) {
  const place = readingPlace(vaultId, path);
  if (!place || place.line < 2) return;
  requestAnimationFrame(() => {
    const scroll = open.get(keyOf(vaultId, path));
    if (scroll && scroll.scrollTop === 0) showPlace(scroll, place.line);
  });
}

/** Files under a page that go to their start when they show again. */
const waiting = new Map<string, ResizeObserver>();

/** The user asked for a place in a file, so it does not go to its start. */
export function stopWaitingForStart(vaultId: string, path: string) {
  const key = keyOf(vaultId, path);
  waiting.get(key)?.disconnect();
  waiting.delete(key);
}

/**
 * Shows an open file from its start. The tab can be under a page, where it
 * can't scroll, so then it waits until the tab shows again. Returns how to
 * take it back.
 */
export function showFromStart(vaultId: string, path: string): () => void {
  const key = keyOf(vaultId, path);
  const scroll = open.get(key);
  if (!scroll) return () => undefined;
  const toStart = () => {
    scroll.scrollTop = 0;
  };
  if (scroll.clientHeight) {
    toStart();
    return () => goBack(vaultId, path);
  }
  const shown = new ResizeObserver(() => {
    if (!scroll.clientHeight) return;
    stopWaitingForStart(vaultId, path);
    toStart();
  });
  stopWaitingForStart(vaultId, path);
  waiting.set(key, shown);
  shown.observe(scroll);
  return () => {
    stopWaitingForStart(vaultId, path);
    goBack(vaultId, path);
  };
}

/** Keeps the place of a note from now on. Returns how to stop. */
export function keepReadingPlace(vaultId: string, path: string) {
  const key = keyOf(vaultId, path);
  kept.add(key);
  if (open.has(key)) goBack(vaultId, path);
  return () => {
    kept.delete(key);
  };
}

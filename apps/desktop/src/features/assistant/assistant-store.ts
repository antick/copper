import { useSyncExternalStore } from "react";
import type { JournalEntry } from "@/lib/copper/journal";

/** What the assistant panel works on. */
export type AssistantTarget =
  | {
      kind:
        | "summary"
        | "organize"
        | "links"
        | "diagram"
        | "ideas"
        | "draft"
        | "edit";
      path: string;
    }
  /** Questions about notes. The open note is where an answer can go. */
  | { kind: "ask"; path?: string }
  | { kind: "explain"; path: string; quote: string; page?: number }
  | { kind: "entry"; entry: JournalEntry }
  | { kind: "entries"; title: string; entries: JournalEntry[] };

interface Snapshot {
  ready: boolean;
  target: AssistantTarget | null;
  /** Changes with every request, so asking again starts over. */
  request: number;
}

let snapshot: Snapshot = { ready: false, target: null, request: 0 };
let opener: HTMLElement | null = null;
const listeners = new Set<() => void>();

function publish(next: Partial<Snapshot>) {
  snapshot = { ...snapshot, ...next };
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const useAssistant = () =>
  useSyncExternalStore(subscribe, () => snapshot);

/** Whether a provider is set up. Assistant actions stay hidden until then. */
export const useAssistantReady = () =>
  useSyncExternalStore(subscribe, () => snapshot.ready);

export function setAssistantReady(ready: boolean) {
  if (ready !== snapshot.ready) publish({ ready });
}

export function openAssistant(target: AssistantTarget) {
  if (!snapshot.target)
    opener =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
  publish({ target, request: snapshot.request + 1 });
}

/** Follows a renamed file or folder, without asking the model again. */
export function renameAssistantPath(from: string, to: string) {
  const moved = (path: string) =>
    path === from || path.startsWith(`${from}/`)
      ? `${to}${path.slice(from.length)}`
      : path;
  if (selection) selection = { ...selection, path: moved(selection.path) };
  const { target } = snapshot;
  if (
    target &&
    "path" in target &&
    target.path !== undefined &&
    moved(target.path) !== target.path
  )
    publish({ target: { ...target, path: moved(target.path) } });
}

export function closeAssistant() {
  publish({ target: null });
  if (opener?.isConnected) opener.focus();
  opener = null;
}

interface TrackedSelection {
  text: string;
  /** The file the text was selected in. */
  path: string;
  page?: number;
}
let selection: TrackedSelection | null = null;

/**
 * Remembers the last text selected in an editor, reader or PDF, because
 * opening the command palette moves focus away from it.
 */
export function trackSelection(activePath: () => string | undefined) {
  const onChange = () => {
    const current = window.getSelection();
    const node = current?.anchorNode;
    const element = node instanceof Element ? node : node?.parentElement;
    if (!element?.closest(".copper-pane-editor .copper-scroll")) return;
    const text = current?.toString().trim() ?? "";
    const path = activePath();
    const page = Number(
      element.closest<HTMLElement>(".page[data-page-number]")?.dataset
        .pageNumber,
    );
    selection = text && path ? { text, path, ...(page ? { page } : {}) } : null;
  };
  document.addEventListener("selectionchange", onChange);
  return () => {
    document.removeEventListener("selectionchange", onChange);
    selection = null;
  };
}

/** The remembered selection, only while its own file is the active one. */
export const selectedText = (activePath: string | undefined) =>
  selection && selection.path === activePath ? selection : null;

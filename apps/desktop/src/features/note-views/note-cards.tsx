import { useVirtualizer } from "@tanstack/react-virtual";
import { Plus } from "lucide-react";
import {
  type KeyboardEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  NoteContextMenu,
  type NoteFileActions,
} from "@/features/file-tree/note-context-menu";
import { LockMark } from "@/features/locks/lock-bar";
import { useLocks } from "@/features/locks/locks";
import { NoteThumbnail } from "@/features/search/note-thumbnail";
import { plainSnippet } from "@/features/search/plain-snippet";
import type { NoteRecord } from "@/lib/copper/note-views";
import { pillTone } from "@/lib/pills";
import { lockAround } from "../../../shared/locks";
import "./note-cards.css";

const CARD = 210;
const GAP = 12;
const EDGE = 24;
const SHOWN_TAGS = 3;

/** How many cards stand beside each other. */
export const cardColumns = (width: number) =>
  Math.max(1, Math.floor((width - 2 * EDGE + GAP) / (CARD + GAP)));

/** Notes as cards with their first picture. Arrow keys move between them. */
export function NoteCards({
  vaultId,
  notes,
  onOpen,
  onPin,
  onNewNote,
  fileActions,
}: {
  vaultId?: string;
  notes: readonly NoteRecord[];
  onOpen: (path: string) => void;
  onPin: (path: string) => void;
  onNewNote?: () => void;
  fileActions?: NoteFileActions;
}) {
  const host = useRef<HTMLDivElement>(null);
  const locks = useLocks(vaultId);
  const [columns, setColumns] = useState(3);
  /** The card that Tab reaches. */
  const [current, setCurrent] = useState<string>();
  /** The card that gets the focus once it is drawn. */
  const wanted = useRef<string>(undefined);
  useLayoutEffect(() => {
    const element = host.current;
    if (!element) return;
    const measure = () => {
      if (element.clientWidth) setColumns(cardColumns(element.clientWidth));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const places = useMemo(
    () => new Map(notes.map(({ path }, index) => [path, index])),
    [notes],
  );
  const virtualizer = useVirtualizer({
    count: Math.ceil(notes.length / columns),
    getScrollElement: () => host.current,
    estimateSize: () => 200 + GAP,
    overscan: 3,
    paddingEnd: 12,
  });
  const rows = virtualizer.getVirtualItems();
  const shown = rows.flatMap(({ index }) =>
    notes.slice(index * columns, (index + 1) * columns),
  );
  // When the last card with the focus is far away, Tab reaches one in sight.
  const first = (virtualizer.range?.startIndex ?? 0) * columns;
  const reached = shown.some(({ path }) => path === current)
    ? current
    : (notes[first] ?? shown[0])?.path;

  /** Runs after each drawing, because far cards are drawn a little later. */
  useLayoutEffect(() => {
    if (!wanted.current) return;
    const card = [
      ...(host.current?.querySelectorAll<HTMLElement>("[data-card]") ?? []),
    ].find((element) => element.dataset.card === wanted.current);
    if (!card) return;
    wanted.current = undefined;
    card.focus({ preventScroll: true });
  });

  function onKeyDown(event: KeyboardEvent, path: string) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const at = places.get(path) ?? 0;
    const last = notes.length - 1;
    const page = Math.max(1, rows.length - 6) * columns;
    const steps: Record<string, number> = {
      ArrowLeft: at - 1,
      ArrowRight: at + 1,
      // A short last row still takes a step down.
      ArrowUp: at - columns < 0 ? at : at - columns,
      ArrowDown:
        at + columns > last &&
        Math.floor(at / columns) < Math.floor(last / columns)
          ? last
          : at + columns > last
            ? at
            : at + columns,
      PageUp: at - page,
      PageDown: at + page,
      Home: 0,
      End: last,
    };
    const to = steps[event.key];
    if (to === undefined) return;
    event.preventDefault();
    const index = Math.max(0, Math.min(last, to));
    const next = notes[index]?.path;
    if (!next) return;
    virtualizer.scrollToIndex(Math.floor(index / columns), { align: "auto" });
    wanted.current = next;
    setCurrent(next);
  }

  return (
    <div ref={host} className="copper-note-cards">
      {/* Only the rows in sight are drawn, and they need a place of their own. */}
      <div
        role="list"
        aria-label="Notes"
        style={{ height: virtualizer.getTotalSize(), position: "relative" }}
      >
        {rows.map((row) => (
          <div
            key={row.key}
            ref={virtualizer.measureElement}
            data-index={row.index}
            role="presentation"
            className="copper-note-cards-row"
            style={{
              gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
              transform: `translateY(${row.start}px)`,
            }}
          >
            {notes
              .slice(row.index * columns, (row.index + 1) * columns)
              .map((note, column) => {
                const locked = lockAround(note.path, locks) !== undefined;
                const text = plainSnippet(note.snippet, note.title);
                return (
                  <div
                    key={note.path}
                    role="listitem"
                    aria-setsize={notes.length}
                    aria-posinset={row.index * columns + column + 1}
                  >
                    <NoteContextMenu
                      path={note.path}
                      actions={fileActions}
                      onPin={onPin}
                    >
                      <button
                        type="button"
                        className="copper-note-picture-card"
                        data-card={note.path}
                        title={note.path}
                        tabIndex={note.path === reached ? 0 : -1}
                        onFocus={() => setCurrent(note.path)}
                        onKeyDown={(event) => onKeyDown(event, note.path)}
                        onClick={(event) =>
                          event.metaKey || event.ctrlKey
                            ? onPin(note.path)
                            : onOpen(note.path)
                        }
                      >
                        {vaultId && note.image ? (
                          <NoteThumbnail
                            key={note.image}
                            vaultId={vaultId}
                            path={note.image}
                          />
                        ) : null}
                        <strong>
                          <span>{note.title}</span>
                          {locked ? (
                            <>
                              <LockMark />
                              <span className="sr-only">Locked</span>
                            </>
                          ) : null}
                        </strong>
                        {text ? <span data-text>{text}</span> : null}
                        {note.tags.length ? (
                          <span className="copper-note-field-labels">
                            {note.tags.slice(0, SHOWN_TAGS).map((tag) => {
                              const tone = pillTone(tag);
                              return (
                                <span
                                  key={tag}
                                  className="copper-chip"
                                  style={{
                                    background: tone.bg,
                                    color: tone.fg,
                                  }}
                                >
                                  {tag}
                                </span>
                              );
                            })}
                            {note.tags.length > SHOWN_TAGS ? (
                              <small>+{note.tags.length - SHOWN_TAGS}</small>
                            ) : null}
                          </span>
                        ) : null}
                      </button>
                    </NoteContextMenu>
                  </div>
                );
              })}
          </div>
        ))}
      </div>
      {onNewNote ? (
        <button
          type="button"
          className="copper-note-view-new"
          onClick={onNewNote}
        >
          <Plus size={14} aria-hidden /> New note
        </button>
      ) : null}
    </div>
  );
}

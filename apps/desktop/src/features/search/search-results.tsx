import { useVirtualizer } from "@tanstack/react-virtual";
import { type MouseEvent, useEffect, useMemo, useRef } from "react";
import {
  FileSelectionBar,
  useFileSelection,
} from "@/features/file-tree/file-selection";
import {
  NoteContextMenu,
  type NoteFileActions,
} from "@/features/file-tree/note-context-menu";
import { LockMark } from "@/features/locks/lock-bar";
import { useLock } from "@/features/locks/locks";
import {
  type TodoProgress,
  useTodoProgress,
} from "@/features/note-todos/queries";
import { NoteThumbnail } from "@/features/search/note-thumbnail";
import { plainSnippet } from "@/features/search/plain-snippet";
import type { SearchHit } from "@/lib/copper/search";
import { formatRelativeTime } from "@/lib/format-time";
import { pillTone } from "@/lib/pills";

const VIRTUALIZE_AFTER = 80;
const SHOWN_TAGS = 2;

export function SearchResults({
  notes,
  cursor,
  selectedPath,
  onOpen,
  onPin,
  onDoubleClick,
  emptyLabel = "No notes in this view.",
  fileActions,
  vaultId,
}: {
  notes: SearchHit[];
  cursor?: number;
  selectedPath?: string;
  onOpen: (path: string) => void;
  onPin?: (path: string) => void;
  onDoubleClick?: (path: string) => void;
  emptyLabel?: string;
  fileActions?: NoteFileActions;
  /** Shows images and to-do progress of the notes. */
  vaultId?: string;
}) {
  const progress = useTodoProgress(vaultId);
  const selection = useFileSelection(
    useMemo(() => notes.map(({ path }) => path), [notes]),
    selectedPath,
  );
  // Only lists with file menus can change files.
  const chosen = fileActions ? selection : undefined;
  const parentRef = useRef<HTMLDivElement>(null);
  const virtualizer = useVirtualizer({
    count: notes.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 92,
    enabled: notes.length > VIRTUALIZE_AFTER,
  });

  const current = cursor === undefined ? undefined : notes[cursor]?.path;
  useEffect(() => {
    if (cursor === undefined || !current) return;
    if (virtualizer.options.enabled)
      virtualizer.scrollToIndex(cursor, { align: "auto" });
    else
      parentRef.current
        ?.querySelector<HTMLElement>('[data-selected="true"]')
        ?.scrollIntoView?.({ block: "nearest" });
  }, [current, cursor, virtualizer]);
  if (notes.length === 0) {
    return <p className="copper-empty">{emptyLabel}</p>;
  }

  if (notes.length <= VIRTUALIZE_AFTER) {
    return (
      <div ref={parentRef} className="copper-scroll" data-testid="note-results">
        <div className="copper-note-list">
          {notes.map((note, index) => (
            <NoteRow
              key={note.path}
              index={index}
              note={note}
              selected={note.path === selectedPath}
              onOpen={onOpen}
              onPin={onPin}
              onDoubleClick={onDoubleClick}
              fileActions={fileActions}
              vaultId={vaultId}
              progress={progress.get(note.path)}
              chosen={chosen?.chosen.has(note.path)}
              onPick={chosen?.pick}
            />
          ))}
        </div>
        {chosen ? <FileSelectionBar {...chosen} /> : null}
      </div>
    );
  }

  return (
    <div ref={parentRef} className="copper-scroll" data-testid="note-results">
      <div style={{ height: virtualizer.getTotalSize(), position: "relative" }}>
        {virtualizer.getVirtualItems().map((item) => {
          const note = notes[item.index];
          if (!note) {
            return null;
          }
          return (
            <div
              key={note.path}
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                width: "100%",
                transform: `translateY(${item.start}px)`,
              }}
            >
              <div className="copper-note-list">
                <NoteRow
                  index={item.index}
                  note={note}
                  selected={note.path === selectedPath}
                  onOpen={onOpen}
                  onPin={onPin}
                  onDoubleClick={onDoubleClick}
                  fileActions={fileActions}
                  vaultId={vaultId}
                  progress={progress.get(note.path)}
                  chosen={chosen?.chosen.has(note.path)}
                  onPick={chosen?.pick}
                />
              </div>
            </div>
          );
        })}
      </div>
      {chosen ? <FileSelectionBar {...chosen} /> : null}
    </div>
  );
}

function NoteRow({
  index,
  note,
  selected,
  onOpen,
  onPin,
  onDoubleClick,
  fileActions,
  vaultId,
  progress,
  chosen,
  onPick,
}: {
  chosen?: boolean;
  onPick?: (event: MouseEvent, path: string) => boolean;
  index: number;
  note: SearchHit;
  selected: boolean;
  onOpen: (path: string) => void;
  onPin?: (path: string) => void;
  onDoubleClick?: (path: string) => void;
  fileActions?: NoteFileActions;
  vaultId?: string;
  progress?: TodoProgress;
}) {
  const folder = note.path.split("/").slice(0, -1).join("/");
  const locked = useLock(vaultId, note.path) !== undefined;
  return (
    <NoteContextMenu path={note.path} actions={fileActions} onPin={onPin}>
      <button
        type="button"
        className="copper-note-row"
        data-row-index={index}
        data-selected={selected}
        data-chosen={chosen || undefined}
        aria-current={selected ? "true" : undefined}
        onClick={(event) => {
          if (onPick?.(event, note.path)) return;
          if (!onDoubleClick || event.detail < 2) onOpen(note.path);
        }}
        onDoubleClick={() => (onDoubleClick ?? onPin)?.(note.path)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && onPin) {
            event.preventDefault();
            onPin(note.path);
          }
        }}
      >
        <div className="copper-note-body">
          <div className="copper-note-title">
            <span>{note.title || note.path}</span>
            {locked ? (
              <>
                <LockMark />
                <span className="sr-only">Locked</span>
              </>
            ) : null}
            {progress ? <TodoRing {...progress} /> : null}
          </div>
          <div className="copper-note-snippet">
            {plainSnippet(note.snippet, note.title) || folder || note.path}
          </div>
          <div className="copper-note-meta">
            <span className="copper-note-time">
              {formatRelativeTime(note.mtimeNs)}
            </span>
            {folder ? (
              <span className="copper-note-folder">{folder}</span>
            ) : null}
            {note.tags.slice(0, SHOWN_TAGS).map((tag) => {
              const tone = pillTone(tag);
              return (
                <span
                  key={tag}
                  className="copper-chip"
                  style={{ background: tone.bg, color: tone.fg }}
                >
                  {tag}
                </span>
              );
            })}
            {note.tags.length > SHOWN_TAGS ? (
              <span>+{note.tags.length - SHOWN_TAGS}</span>
            ) : null}
          </div>
        </div>
        {vaultId && note.image ? (
          <NoteThumbnail vaultId={vaultId} path={note.image} />
        ) : null}
      </button>
    </NoteContextMenu>
  );
}

const RING = 2 * Math.PI * 5;

/** How many of a note's to-dos are done. */
function TodoRing({ done, total }: TodoProgress) {
  const label = `${done} of ${total} to-dos done`;
  return (
    <svg
      className="copper-note-ring"
      data-done={done === total || undefined}
      width="14"
      height="14"
      viewBox="0 0 14 14"
      fill="none"
      strokeWidth="2"
      role="img"
      aria-label={label}
    >
      <title>{label}</title>
      <circle cx="7" cy="7" r="5" />
      <circle
        cx="7"
        cy="7"
        r="5"
        transform="rotate(-90 7 7)"
        strokeDasharray={`${(RING * done) / total} ${RING}`}
      />
    </svg>
  );
}

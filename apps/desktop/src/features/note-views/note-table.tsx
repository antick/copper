import { ArrowDown, ArrowUp, FileText, Plus } from "lucide-react";
import { useState } from "react";
import {
  NoteContextMenu,
  type NoteFileActions,
} from "@/features/file-tree/note-context-menu";
import { fieldLabel, NoteField } from "@/features/note-views/note-field";
import {
  DEFAULT_COLUMNS,
  type NoteRecord,
  type NoteView,
  TITLE_FIELD,
} from "@/lib/copper/note-views";

const PAGE = 200;

export function NoteTable({
  notes,
  search,
  onOpen,
  onPin,
  onSort,
  onNewNote,
  fileActions,
}: {
  notes: readonly NoteRecord[];
  search: NoteView;
  onOpen: (path: string) => void;
  onPin: (path: string) => void;
  /** Left out where the order is fixed. */
  onSort?: (property: string, descending: boolean) => void;
  onNewNote?: () => void;
  fileActions?: NoteFileActions;
}) {
  const [limit, setLimit] = useState(PAGE);
  const columns = [TITLE_FIELD, ...(search.columns ?? DEFAULT_COLUMNS)];
  const sortBy = search.sortBy ?? "updated";
  // Without a chosen order the newest notes come first.
  const descending = search.sortBy ? Boolean(search.descending) : true;
  return (
    <div className="copper-note-view-scroll">
      <table className="copper-note-table">
        <thead>
          <tr>
            {columns.map((property) => {
              const sorted = property === sortBy;
              const Arrow = descending ? ArrowDown : ArrowUp;
              return (
                <th
                  key={property}
                  scope="col"
                  aria-sort={
                    sorted
                      ? descending
                        ? "descending"
                        : "ascending"
                      : undefined
                  }
                >
                  <button
                    type="button"
                    disabled={!onSort}
                    onClick={() =>
                      onSort?.(
                        property,
                        sorted ? !descending : property === "updated",
                      )
                    }
                  >
                    {fieldLabel(property)}
                    {sorted ? <Arrow size={12} aria-hidden /> : null}
                  </button>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {notes.slice(0, limit).map((note) => (
            <NoteContextMenu
              key={note.path}
              path={note.path}
              actions={fileActions}
              onPin={onPin}
            >
              <tr>
                {columns.map((property) =>
                  property === TITLE_FIELD ? (
                    <th key={property} scope="row">
                      <button
                        type="button"
                        title={note.path}
                        onClick={(event) =>
                          event.metaKey || event.ctrlKey
                            ? onPin(note.path)
                            : onOpen(note.path)
                        }
                      >
                        <FileText size={14} strokeWidth={1.75} aria-hidden />
                        <span>{note.title}</span>
                      </button>
                    </th>
                  ) : (
                    <td key={property}>
                      <NoteField note={note} property={property} />
                    </td>
                  ),
                )}
              </tr>
            </NoteContextMenu>
          ))}
        </tbody>
      </table>
      <div className="copper-note-view-more">
        {notes.length > limit ? (
          <button
            type="button"
            className="copper-text-button"
            onClick={() => setLimit(limit + PAGE)}
          >
            Show more ({(notes.length - limit).toLocaleString()} left)
          </button>
        ) : null}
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
    </div>
  );
}

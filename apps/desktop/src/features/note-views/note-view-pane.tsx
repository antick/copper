import { LayoutGrid, List, Plus, SquareKanban, Table2 } from "lucide-react";
import { useMemo } from "react";
import type { NoteFileActions } from "@/features/file-tree/note-context-menu";
import { NoteBoard } from "@/features/note-views/note-board";
import { NoteCards } from "@/features/note-views/note-cards";
import { NoteFilters } from "@/features/note-views/note-filters";
import { NoteTable } from "@/features/note-views/note-table";
import { usePropertyUses } from "@/features/note-views/queries";
import {
  canGroupChange,
  columnValue,
  DEFAULT_GROUP,
  NOTE_FIELDS,
  type NoteRecord,
  type NoteView,
  type NoteViewMode,
} from "@/lib/copper/note-views";
import type { SavedSearch } from "@/lib/copper/saved-searches";
import type { PropertyScalar } from "../../../shared/moved-value";
import "./note-views.css";

const MODES = [
  { id: "list", label: "List", icon: List },
  { id: "table", label: "Table", icon: Table2 },
  { id: "board", label: "Board", icon: SquareKanban },
  { id: "cards", label: "Cards", icon: LayoutGrid },
] as const;

/** Switches a saved search between a list, a table, a board and cards. */
export function NoteViewSwitch({
  mode,
  onChange,
  compact = false,
}: {
  mode: NoteViewMode;
  onChange: (mode: NoteViewMode) => void;
  compact?: boolean;
}) {
  return (
    <fieldset
      className="copper-view-switch"
      aria-label="Show as"
      data-compact={compact || undefined}
    >
      {MODES.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          type="button"
          aria-pressed={mode === id}
          aria-label={label}
          title={label}
          onClick={() => onChange(id)}
        >
          <Icon size={14} strokeWidth={1.75} aria-hidden />
          {compact ? null : label}
        </button>
      ))}
    </fieldset>
  );
}

/** A saved search shown as a table, a board or cards. */
export function NoteViewPane({
  vaultId,
  search,
  notes,
  onChange,
  onOpen,
  onPin,
  onNewNote,
  onMoveNote,
  fileActions,
}: {
  vaultId?: string;
  search: SavedSearch;
  /** Filtered and sorted notes, or undefined while they load. */
  notes?: NoteRecord[];
  onChange: (view: NoteView) => void;
  onOpen: (path: string) => void;
  onPin: (path: string) => void;
  /** Creates a note that belongs in the view, in a board column if given. */
  onNewNote: (values: Record<string, PropertyScalar>) => void;
  /** Moves a note to the column with this value. */
  onMoveNote: (path: string, name: string, value: PropertyScalar) => void;
  fileActions?: NoteFileActions;
}) {
  const uses = usePropertyUses(vaultId);
  const properties = useMemo(
    () => [
      ...new Set([
        "status",
        "date",
        ...NOTE_FIELDS,
        ...uses.map(({ name }) => name),
      ]),
    ],
    [uses],
  );
  const mode = search.view ?? "list";
  const groupBy = search.groupBy ?? DEFAULT_GROUP;
  const { id: _id, name: _name, query: _query, ...view } = search;
  const change = (patch: Partial<NoteView>) => onChange({ ...view, ...patch });
  return (
    <section className="copper-note-view" aria-label={search.name}>
      <header className="copper-note-view-header">
        <h2>{search.name}</h2>
        <span role="status">
          {notes
            ? `${notes.length} ${notes.length === 1 ? "note" : "notes"}`
            : "Loading…"}
        </span>
        <NoteViewSwitch
          mode={mode}
          onChange={(next) => change({ view: next })}
        />
      </header>
      <NoteFilters
        search={search}
        properties={properties}
        uses={uses}
        onChange={change}
      />
      {!notes ? null : notes.length === 0 ? (
        <div className="copper-empty">
          <p>No notes match this view.</p>
          <button
            type="button"
            className="copper-text-button"
            onClick={() => onNewNote({})}
          >
            <Plus size={14} aria-hidden /> New note
          </button>
        </div>
      ) : mode === "board" ? (
        <NoteBoard
          notes={notes}
          groupBy={groupBy}
          movable={canGroupChange(groupBy)}
          onOpen={onOpen}
          onPin={onPin}
          onMove={(path, value) =>
            onMoveNote(path, groupBy, columnValue(notes, groupBy, value))
          }
          onNewNote={(value) =>
            onNewNote(
              canGroupChange(groupBy)
                ? { [groupBy]: columnValue(notes, groupBy, value) }
                : {},
            )
          }
          fileActions={fileActions}
        />
      ) : mode === "cards" ? (
        <NoteCards
          vaultId={vaultId}
          notes={notes}
          onOpen={onOpen}
          onPin={onPin}
          onNewNote={() => onNewNote({})}
          fileActions={fileActions}
        />
      ) : (
        <NoteTable
          notes={notes}
          search={search}
          onOpen={onOpen}
          onPin={onPin}
          onSort={(sortBy, descending) => change({ sortBy, descending })}
          onNewNote={() => onNewNote({})}
          fileActions={fileActions}
        />
      )}
    </section>
  );
}

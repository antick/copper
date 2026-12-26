import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { showNotice } from "@/components/shell/notice";
import { requestNoteLine } from "@/features/editor/note-heading-requests";
import { useNoteTodos } from "@/features/note-todos/queries";
import { NoteBoard } from "@/features/note-views/note-board";
import { NoteTable } from "@/features/note-views/note-table";
import { changeNote, useMoveNote } from "@/features/note-views/queries";
import { openSearchPage } from "@/features/search/open-search";
import { vaultKeys } from "@/features/vault/queries";
import { copper } from "@/lib/copper";
import type { NoteTodoItem } from "@/lib/copper/note-todos";
import {
  canGroupChange,
  columnValue,
  DEFAULT_GROUP,
} from "@/lib/copper/note-views";
import { messageOf } from "@/lib/message-of";
import { type LiveList, parseLiveList } from "../../../shared/live-list";
import { parseNoteQuery } from "../../../shared/note-query";
import "./live-list.css";

export interface LiveListProps {
  vaultId: string;
  /** The note that has the block. `links-to:this` means it. */
  path: string;
  source: string;
  onOpen: (path: string) => void;
}

/** Notes or to-dos that match the search of a block, kept up to date. */
export function LiveListView({ vaultId, path, source, onOpen }: LiveListProps) {
  const list = useMemo(() => parseLiveList(source), [source]);
  const parsed = useMemo(() => parseNoteQuery(list.query), [list.query]);
  const usable = parsed.groups.length > 0 || Boolean(parsed.sort);
  const records = useQuery({
    queryKey: [
      ...vaultKeys.notes(vaultId, "records"),
      list.query,
      "from",
      path,
    ],
    queryFn: () => copper.search.records(vaultId, list.query, path),
    enabled: usable,
    placeholderData: (previous) => previous,
  });
  const notes = useMemo(
    () => (records.data ?? []).filter((note) => note.path !== path),
    [records.data, path],
  );
  const problems = [...list.problems, ...parsed.unread];
  return (
    <section
      className="copper-live-list"
      aria-label={`Live list: ${list.query || "empty"}`}
    >
      {problems.length ? (
        <p className="copper-live-list-note" role="status">
          Copper can’t read {problems.join(", ")}.
        </p>
      ) : null}
      {!usable ? (
        <p className="copper-live-list-note">
          Write a search here, such as tag:work or has:todo.
        </p>
      ) : records.isError ? (
        <p className="copper-live-list-note" role="alert">
          Couldn’t load this list: {messageOf(records.error)}
        </p>
      ) : records.isPending ? (
        <p className="copper-live-list-note" role="status">
          Loading…
        </p>
      ) : list.show === "todos" ? (
        <Todos
          vaultId={vaultId}
          list={list}
          paths={notes.map((note) => note.path)}
          onOpen={onOpen}
        />
      ) : !notes.length ? (
        <p className="copper-live-list-note">No notes match now.</p>
      ) : list.show === "table" ? (
        <NoteTable
          notes={notes.slice(0, list.limit)}
          search={{
            columns: list.columns,
            sortBy: parsed.sort?.field,
            descending: parsed.sort?.descending,
          }}
          onOpen={onOpen}
          onPin={onOpen}
        />
      ) : list.show === "board" ? (
        <Board
          vaultId={vaultId}
          notes={notes.slice(0, list.limit)}
          groupBy={list.group ?? DEFAULT_GROUP}
          onOpen={onOpen}
        />
      ) : (
        <ul className="copper-live-list-notes">
          {notes.slice(0, list.limit).map((note) => (
            <li key={note.path}>
              <button
                type="button"
                title={note.path}
                onClick={() => onOpen(note.path)}
              >
                {note.title}
              </button>
            </li>
          ))}
        </ul>
      )}
      {list.show !== "todos" && notes.length > list.limit ? (
        <button
          type="button"
          className="copper-text-button"
          onClick={() => openSearchPage(list.query)}
        >
          Show all {notes.length}
        </button>
      ) : null}
    </section>
  );
}

function Board({
  vaultId,
  notes,
  groupBy,
  onOpen,
}: {
  vaultId: string;
  notes: Parameters<typeof NoteBoard>[0]["notes"];
  groupBy: string;
  onOpen: (path: string) => void;
}) {
  const move = useMoveNote(vaultId);
  return (
    <NoteBoard
      notes={notes}
      groupBy={groupBy}
      movable={canGroupChange(groupBy)}
      onOpen={onOpen}
      onPin={onOpen}
      onMove={(path, value) =>
        void move(path, groupBy, columnValue(notes, groupBy, value)).catch(
          (cause: unknown) =>
            showNotice({ text: `Couldn’t move the note: ${messageOf(cause)}` }),
        )
      }
    />
  );
}

function Todos({
  vaultId,
  list,
  paths,
  onOpen,
}: {
  vaultId: string;
  list: LiveList;
  paths: readonly string[];
  onOpen: (path: string) => void;
}) {
  const client = useQueryClient();
  const query = useNoteTodos(vaultId);
  const [busy, setBusy] = useState(false);
  const { open, done } = useMemo(() => {
    const has = parseNoteQuery(list.query)
      .groups.flat()
      .flatMap((clause) =>
        clause.kind === "has" && !clause.not ? [clause.value] : [],
      );
    return { open: has.includes("todo"), done: has.includes("done") };
  }, [list.query]);
  const todos = useMemo(() => {
    const order = new Map(paths.map((path, at) => [path, at]));
    return (query.data ?? [])
      .filter((todo) => order.has(todo.path) && (todo.done ? done : open))
      .sort(
        (a, b) =>
          (order.get(a.path) ?? 0) - (order.get(b.path) ?? 0) ||
          a.line - b.line,
      );
  }, [query.data, paths, open, done]);

  async function toggle(todo: NoteTodoItem) {
    if (busy) return;
    setBusy(true);
    try {
      await changeNote(client, vaultId, todo.path, () =>
        copper.noteTodos.change(vaultId, todo, { done: !todo.done }),
      );
    } catch (cause) {
      showNotice({ text: `Couldn’t change the to-do: ${messageOf(cause)}` });
      void query.refetch();
    } finally {
      setBusy(false);
    }
  }

  if (!todos.length)
    return <p className="copper-live-list-note">No to-dos match now.</p>;
  return (
    <ul className="copper-live-list-todos">
      {todos.slice(0, list.limit).map((todo) => (
        <li key={`${todo.path}:${todo.line}`}>
          <input
            type="checkbox"
            aria-label={todo.text}
            checked={todo.done}
            disabled={busy}
            onChange={() => void toggle(todo)}
          />
          <button
            type="button"
            title={todo.path}
            onClick={() => {
              requestNoteLine(vaultId, todo.path, {
                line: todo.line,
                raw: todo.raw,
              });
              onOpen(todo.path);
            }}
          >
            <span data-done={todo.done || undefined}>{todo.text}</span>
            <small>{[todo.title, todo.due].filter(Boolean).join(" · ")}</small>
          </button>
        </li>
      ))}
    </ul>
  );
}

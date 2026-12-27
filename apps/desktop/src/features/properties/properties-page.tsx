import { useQueryClient } from "@tanstack/react-query";
import { ChevronRight, FileText, Pencil, Search } from "lucide-react";
import { useId, useMemo, useRef, useState } from "react";
import { showNotice } from "@/components/shell/notice";
import { fileKeys } from "@/features/editor/file-keys";
import { useNoteRecords } from "@/features/note-views/queries";
import type { ViewsRenamed } from "@/features/search/use-saved-searches";
import { vaultKeys } from "@/features/vault/queries";
import { copper } from "@/lib/copper";
import { flushOpenDocuments } from "@/lib/copper/events";
import {
  type NoteRecord,
  noteValues,
  propertyUses,
} from "@/lib/copper/note-views";
import { messageOf } from "@/lib/message-of";
import { leftLocked } from "../../../shared/locks";
import {
  type PropertyRename,
  propertyNameProblem,
} from "../../../shared/property-names";
import "./properties-page.css";

const countOf = (count: number, one = "note") =>
  `${count} ${one}${count === 1 ? "" : "s"}`;
const VALUE_PAGE = 100;
type RenameInViews = (from: string, to: string) => ViewsRenamed;

/** All property names of the Vault with their values and notes. */
export function PropertiesPage({
  vaultId,
  onOpen,
  onRenameInViews,
}: {
  vaultId: string;
  /** Makes saved views use the new name. */
  onRenameInViews?: RenameInViews;
  onOpen: (path: string) => void;
}) {
  const records = useNoteRecords(vaultId, "", true);
  const uses = useMemo(() => propertyUses(records.data ?? []), [records.data]);
  const [filter, setFilter] = useState("");
  const [picked, setPicked] = useState<string>();
  const shown = uses.filter(({ name }) =>
    name.toLowerCase().includes(filter.trim().toLowerCase()),
  );
  const current = shown.find(({ name }) => name === picked) ?? shown[0];

  return (
    <section className="copper-properties-page" aria-label="All properties">
      {records.isError ? (
        <p className="copper-empty" role="alert">
          Couldn’t load the properties: {messageOf(records.error)}
        </p>
      ) : records.isPending ? (
        <p className="copper-empty" role="status">
          Loading properties…
        </p>
      ) : !uses.length ? (
        <p className="copper-empty">
          No note has properties yet. Add one in the Properties pane of a note.
        </p>
      ) : (
        <>
          <nav aria-label="Property names">
            <label className="copper-properties-filter">
              <Search size={14} strokeWidth={1.75} aria-hidden />
              <input
                type="search"
                value={filter}
                aria-label="Filter properties"
                placeholder="Filter"
                onChange={(event) => setFilter(event.target.value)}
              />
            </label>
            <ul>
              {shown.map(({ name, count }) => (
                <li key={name}>
                  <button
                    type="button"
                    aria-current={name === current?.name || undefined}
                    onClick={() => setPicked(name)}
                  >
                    <span>{name}</span>
                    <span className="copper-properties-count">{count}</span>
                    <span className="sr-only">
                      {count === 1 ? "note" : "notes"}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            {!shown.length ? (
              <p className="copper-empty">No property has this name.</p>
            ) : null}
          </nav>
          {current ? (
            <PropertyDetails
              key={current.name}
              vaultId={vaultId}
              use={current}
              names={uses.map(({ name }) => name)}
              records={records.data ?? []}
              onOpen={onOpen}
              onRenamed={setPicked}
              onRenameInViews={onRenameInViews}
            />
          ) : null}
        </>
      )}
    </section>
  );
}

function PropertyDetails({
  vaultId,
  use,
  names,
  records,
  onOpen,
  onRenamed,
  onRenameInViews,
}: {
  onRenameInViews?: RenameInViews;
  vaultId: string;
  use: ReturnType<typeof propertyUses>[number];
  names: readonly string[];
  records: readonly NoteRecord[];
  onOpen: (path: string) => void;
  onRenamed: (name: string) => void;
}) {
  const [renaming, setRenaming] = useState(false);
  const [open, setOpen] = useState<string>();
  const [limit, setLimit] = useState(VALUE_PAGE);
  const renameButton = useRef<HTMLButtonElement>(null);
  const reserved = propertyNameProblem(use.name);
  const withoutValue = records.filter(
    (note) =>
      Object.hasOwn(note.properties, use.name) &&
      !noteValues(note, use.name).length,
  );
  const values = [
    ...use.values.map(({ value, count }) => ({
      key: `=${value}`,
      label: value,
      count,
    })),
    ...(withoutValue.length
      ? [{ key: "", label: "No value", count: withoutValue.length }]
      : []),
  ];
  const notesWith = (key: string) =>
    key
      ? records.filter((note) =>
          noteValues(note, use.name).includes(key.slice(1)),
        )
      : withoutValue;

  return (
    <div className="copper-properties-details">
      <header>
        <h2>{use.name}</h2>
        <p>
          In {countOf(use.count)}, with {countOf(use.values.length, "value")}
        </p>
        {renaming ? (
          <RenameProperty
            vaultId={vaultId}
            name={use.name}
            count={use.count}
            names={names}
            onRenameInViews={onRenameInViews}
            onDone={(next) => {
              setRenaming(false);
              if (next) onRenamed(next);
              else window.setTimeout(() => renameButton.current?.focus());
            }}
          />
        ) : (
          <button
            ref={renameButton}
            type="button"
            className="copper-text-button"
            disabled={Boolean(reserved)}
            title={reserved}
            onClick={() => setRenaming(true)}
          >
            <Pencil size={13} strokeWidth={1.75} aria-hidden /> Rename in all
            notes…
          </button>
        )}
      </header>
      <ul className="copper-properties-values">
        {values.slice(0, limit).map(({ key, label, count }) => {
          const shown = open === key;
          return (
            <li key={key}>
              <button
                type="button"
                className="copper-properties-value"
                aria-expanded={shown}
                onClick={() => setOpen(shown ? undefined : key)}
              >
                <ChevronRight size={13} strokeWidth={1.75} aria-hidden />
                <span data-empty={!key || undefined}>{label}</span>
                <span className="copper-properties-count">
                  {countOf(count)}
                </span>
              </button>
              {shown ? (
                <ul className="copper-properties-notes">
                  {notesWith(key).map((note) => (
                    <li key={note.path}>
                      <button
                        type="button"
                        title={note.path}
                        onClick={() => onOpen(note.path)}
                      >
                        <FileText size={13} strokeWidth={1.75} aria-hidden />
                        {note.title}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </li>
          );
        })}
      </ul>
      {values.length > limit ? (
        <button
          type="button"
          className="copper-text-button"
          onClick={() => setLimit(limit + VALUE_PAGE)}
        >
          Show more ({values.length - limit} left)
        </button>
      ) : null}
    </div>
  );
}

function RenameProperty({
  vaultId,
  name,
  count,
  names,
  onDone,
  onRenameInViews,
}: {
  onRenameInViews?: RenameInViews;
  vaultId: string;
  name: string;
  count: number;
  names: readonly string[];
  onDone: (next?: string) => void;
}) {
  const queryClient = useQueryClient();
  const id = useId();
  const [text, setText] = useState(name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const next = text.trim();
  const problem = next === name ? undefined : propertyNameProblem(next);

  /** Open notes and lists read the changed files again. */
  const refresh = ({ changed }: PropertyRename) =>
    Promise.all([
      ...changed.flatMap((path) => [
        queryClient.invalidateQueries({
          queryKey: fileKeys.detail(vaultId, path),
        }),
        queryClient.invalidateQueries({
          queryKey: fileKeys.properties(vaultId, path),
        }),
      ]),
      queryClient.invalidateQueries({
        queryKey: vaultKeys.notes(vaultId, "").slice(0, 3),
      }),
    ]);

  async function undo(token: string, views?: ViewsRenamed) {
    try {
      await flushOpenDocuments(vaultId);
      const result = await copper.properties.undoRename(vaultId, token);
      if (result.changed.length) views?.undo();
      await refresh(result);
      showNotice({
        text: `“${name}” is back in ${countOf(result.changed.length)}.${
          result.failed.length
            ? ` ${countOf(result.failed.length)} changed since and stayed.`
            : ""
        }${result.locked?.length ? ` ${leftLocked(result.locked)}` : ""}`,
      });
    } catch (cause) {
      showNotice({ text: messageOf(cause) });
    }
  }

  async function rename() {
    setBusy(true);
    setError(undefined);
    try {
      // Text that is not saved yet would be written over the new name.
      await flushOpenDocuments(vaultId);
      const result = await copper.properties.rename(vaultId, name, next);
      const views = result.changed.length
        ? onRenameInViews?.(name, next)
        : undefined;
      await refresh(result);
      const { changed, taken, failed, locked = [], undo: token } = result;
      showNotice({
        text: [
          `“${name}” is now “${next}” in ${countOf(changed.length)}${
            views?.count ? ` and ${countOf(views.count, "saved view")}` : ""
          }.`,
          taken.length
            ? `${countOf(taken.length)} already had “${next}” and stayed: ${taken.slice(0, 3).join(", ")}${taken.length > 3 ? "…" : ""}`
            : "",
          failed.length
            ? `Couldn’t change ${countOf(failed.length)}: ${failed.slice(0, 3).join(", ")}${failed.length > 3 ? "…" : ""}`
            : "",
          leftLocked(locked),
        ]
          .filter(Boolean)
          .join(" "),
        ...(token
          ? { action: { label: "Undo", run: () => void undo(token, views) } }
          : {}),
      });
      onDone(changed.length ? next : undefined);
    } catch (cause) {
      setError(messageOf(cause));
      setBusy(false);
    }
  }

  return (
    <form
      className="copper-properties-rename"
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy && next !== name && !problem) void rename();
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || busy) return;
        event.stopPropagation();
        onDone();
      }}
    >
      <label htmlFor={id}>New name</label>
      <input
        id={id}
        autoFocus
        value={text}
        readOnly={busy}
        aria-describedby={`${id}-about`}
        aria-invalid={problem ? true : undefined}
        onChange={(event) => setText(event.target.value)}
      />
      <button
        type="submit"
        className="copper-text-button"
        disabled={busy || next === name || Boolean(problem)}
      >
        {busy ? "Renaming…" : `Rename in ${countOf(count)}`}
      </button>
      <button
        type="button"
        className="copper-text-button"
        disabled={busy}
        onClick={() => onDone()}
      >
        Cancel
      </button>
      <p id={`${id}-about`} role={error || problem ? "alert" : undefined}>
        {error ??
          problem ??
          (names.includes(next) && next !== name
            ? `“${next}” is in use. Notes that have both keep them.`
            : "Only the name changes. Values stay as they are.")}
      </p>
    </form>
  );
}

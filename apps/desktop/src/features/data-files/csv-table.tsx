import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { useVirtualizer } from "@tanstack/react-virtual";
import { ArrowDown, ArrowUp, Plus, Search } from "lucide-react";
import {
  type KeyboardEvent,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useDrawingFile } from "@/features/boards/use-drawing-file";
import {
  type Cleaning,
  CleanUpBar,
  CleanUpMenu,
  cleaned,
} from "@/features/data-files/clean-up";
import { ColumnSummaryCard } from "@/features/data-files/column-summary";
import {
  chooseDelimiter,
  delimiterOf,
} from "@/features/data-files/csv-delimiter";
import { DataFileState } from "@/features/data-files/data-file-state";
import { useLock } from "@/features/locks/locks";
import { SettingsSelect } from "@/features/settings/settings-controls";
import {
  type CsvTable as Csv,
  compareCells,
  DELIMITERS,
  parseCsv,
  withCell,
  withColumn,
  withoutColumn,
  withoutRow,
  withRow,
  writeCsv,
} from "../../../shared/csv";

const ROW = 30;
const UNDO_STEPS = 100;
/** How long the pointer rests on a name before its summary shows. */
const REST_MS = 600;
const LEAVE_MS = 200;
const SUMMARY_WIDTH = 216;

interface Place {
  row: number;
  column: number;
}

/** Shows a CSV or TSV file as a table that can be sorted, filtered and edited. */
export function CsvTable({ vaultId, path }: { vaultId: string; path: string }) {
  const file = useDrawingFile(vaultId, path);
  const locked = useLock(vaultId, path) !== undefined;
  return (
    <DataFileState file={file} path={path} vaultId={vaultId}>
      {(contents) => (
        <Sheet
          key={file.generation}
          contents={contents}
          vaultId={vaultId}
          path={path}
          readOnly={
            locked || file.state === "conflict" || Boolean(file.encoding)
          }
          onChange={file.change}
        />
      )}
    </DataFileState>
  );
}

const widthOf = ({ rows }: Csv) =>
  rows.reduce((most, row) => Math.max(most, row.length), 0);

function Sheet({
  contents,
  vaultId,
  path,
  readOnly,
  onChange,
}: {
  contents: string;
  vaultId: string;
  path: string;
  readOnly: boolean;
  onChange: (contents: string) => void;
}) {
  const [saved, setTable] = useState<Csv>(() =>
    parseCsv(contents, delimiterOf(vaultId, path, contents)),
  );
  const [cleaning, setCleaning] = useState<Cleaning>();
  const [onlyMarked, setOnlyMarked] = useState(false);
  const result = useMemo(
    () => (cleaning ? cleaned(saved, cleaning) : undefined),
    [saved, cleaning],
  );
  // New columns can be seen before the user agrees. Rows that go away and
  // cells that change are marked where they stand.
  const table = cleaning?.kind === "split" && result ? result.table : saved;
  const still = readOnly || cleaning !== undefined;
  const [summary, setSummary] = useState<{
    column: number;
    stays: boolean;
    place: { top: number; left: number };
  }>();
  const rest = useRef<number>(undefined);
  useEffect(() => () => window.clearTimeout(rest.current), []);
  const undo = useRef<Csv[]>([]);
  const redo = useRef<Csv[]>([]);
  const [filter, setFilter] = useState("");
  const [sort, setSort] = useState<{ column: number; down: boolean }>();
  const [at, setAt] = useState<Place>({ row: 1, column: 0 });
  const [editing, setEditing] = useState<string | null>(null);
  const host = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  /** The cell that gets the focus once it is drawn. */
  const wanted = useRef<Place>(undefined);
  const [, setAsked] = useState(0);

  const [head = [], ...body] = table.rows;
  const width = useMemo(() => widthOf(table), [table]);
  const savedNames = useMemo(
    () =>
      Array.from(
        {
          length: widthOf(saved),
        },
        (_, column) => nameOf(saved, column),
      ),
    [saved],
  );
  const columns = Array.from({ length: width }, (_, column) => column);
  const widths = useMemo(() => {
    const sample = table.rows.slice(0, 200);
    return Array.from({ length: width }, (_, column) => {
      const longest = sample.reduce(
        (most, row) => Math.max(most, row[column]?.value.length ?? 0),
        0,
      );
      return Math.min(360, Math.max(90, longest * 7.6 + 34));
    });
  }, [table.rows, width]);

  /** The preview of a split has new columns, which move the ones after them. */
  const added = result?.added;
  const sorted =
    sort && added && sort.column >= added.from
      ? { ...sort, column: sort.column + added.count }
      : sort;
  const sortColumn = sorted?.column;
  /** File rows in the order on screen. The first row holds the names. */
  const shown = useMemo(() => {
    const wanted = filter.trim().toLocaleLowerCase();
    const marked =
      onlyMarked && result?.marked.size ? result.marked : undefined;
    const rows = table.rows
      .map((cells, row) => ({ cells, row }))
      .slice(1)
      .filter(
        ({ cells }) =>
          !wanted ||
          cells.some(({ value }) => value.toLocaleLowerCase().includes(wanted)),
      )
      .filter(({ row }) => !marked || marked.has(row));
    if (sort && sortColumn !== undefined)
      rows.sort((a, b) => {
        const left = a.cells[sortColumn]?.value ?? "";
        const right = b.cells[sortColumn]?.value ?? "";
        const order = compareCells(left, right);
        // Empty cells stay last in both directions.
        return sort.down && left.trim() && right.trim() ? -order : order;
      });
    return rows.map(({ row }) => row);
  }, [table.rows, filter, sort, sortColumn, onlyMarked, result]);

  const virtualizer = useVirtualizer({
    count: shown.length,
    getScrollElement: () => host.current,
    estimateSize: () => ROW,
    overscan: 12,
  });
  const items = virtualizer.getVirtualItems();
  const before = items[0]?.start ?? 0;
  const after = virtualizer.getTotalSize() - (items.at(-1)?.end ?? 0);

  function change(next: Csv) {
    // Not the preview of new columns, which is on screen during a split.
    undo.current = [...undo.current.slice(1 - UNDO_STEPS), saved];
    redo.current = [];
    setTable(next);
    onChange(writeCsv(next));
  }
  function step(from: typeof undo, to: typeof undo) {
    if (still) return;
    const next = from.current.pop();
    if (!next) return;
    to.current.push(table);
    // The numbers stand for other columns then.
    if (widthOf(next) !== width) {
      setSort(undefined);
      setSummary(undefined);
    }
    setTable(next);
    onChange(writeCsv(next));
  }
  /** Columns get other places, so what belongs to one of them ends. */
  function reshape(next: Csv) {
    setSort(undefined);
    setSummary(undefined);
    change(next);
  }
  function clean(next: Cleaning) {
    setSummary(undefined);
    setEditing(null);
    setCleaning(next);
  }
  function endCleaning(apply: boolean) {
    setCleaning(undefined);
    setOnlyMarked(false);
    const applied = apply && result && !readOnly;
    if (applied) {
      if (cleaning?.kind === "split") reshape(result.table);
      else change(result.table);
    }
    // The row that had the focus can be gone.
    const column =
      applied || cleaning?.kind !== "split"
        ? at.column
        : (savedColumn(at.column) ?? cleaning.column);
    const last = widthOf(applied ? result.table : saved) - 1;
    // The last column can have been deleted.
    focusCell({ row: 0, column: Math.max(0, Math.min(column, last)) });
  }
  const focusOn = (part: string) =>
    frame.current?.querySelector<HTMLElement>(part)?.focus();
  function summarize(column: number, stays: boolean) {
    window.clearTimeout(rest.current);
    const box = frame.current?.getBoundingClientRect();
    const cell = host.current
      ?.querySelector(`[data-cell="0:${column}"]`)
      ?.getBoundingClientRect();
    if (!box || !cell) return;
    setSummary({
      column,
      stays,
      place: {
        top: cell.bottom - box.top + 4,
        left: Math.max(
          4,
          Math.min(cell.left - box.left, box.width - SUMMARY_WIDTH - 12),
        ),
      },
    });
  }
  /** Shows a summary while the pointer rests on a name, or takes it away. */
  function restOn(column?: number) {
    window.clearTimeout(rest.current);
    if (summary?.stays || cleaning || editing !== null) return;
    if (column === summary?.column) return;
    rest.current = window.setTimeout(
      () =>
        column === undefined ? setSummary(undefined) : summarize(column, false),
      column === undefined ? LEAVE_MS : REST_MS,
    );
  }
  function edit(value: string) {
    window.clearTimeout(rest.current);
    // Nothing else would close it, as the pointer is ignored during an edit.
    if (!summary?.stays) setSummary(undefined);
    setEditing(value);
  }
  /** The place of a column in the file, also during the preview of a split. */
  function savedColumn(column: number) {
    if (!added || column < added.from) return column;
    return column < added.from + added.count ? undefined : column - added.count;
  }
  function sortBy(column: number, down: boolean) {
    const place = savedColumn(column);
    if (place !== undefined) setSort({ column: place, down });
  }
  /** Reads the same text in another way. The file stays as it is. */
  function splitAt(sign: string) {
    chooseDelimiter(vaultId, path, sign);
    undo.current = [];
    redo.current = [];
    setSort(undefined);
    setSummary(undefined);
    setAt({ row: 1, column: 0 });
    setTable(parseCsv(writeCsv(table), sign));
  }
  /** Runs after each drawing, so that no key press falls between two cells. */
  useLayoutEffect(() => {
    if (!wanted.current) return;
    const { row, column } = wanted.current;
    const cell = host.current?.querySelector<HTMLElement>(
      `[data-cell="${row}:${column}"]`,
    );
    // Far rows are drawn after the list has moved there.
    if (!cell) return;
    wanted.current = undefined;
    cell.focus({ preventScroll: true });
  });
  function focusCell(place: Place) {
    setAt(place);
    const index = shown.indexOf(place.row);
    if (index >= 0) virtualizer.scrollToIndex(index, { align: "auto" });
    wanted.current = place;
    // A cell that is already in place needs no new drawing.
    setAsked((count) => count + 1);
  }
  function move(rows: number, across: number) {
    const order = [0, ...shown];
    const row =
      order[
        Math.max(0, Math.min(order.length - 1, order.indexOf(at.row) + rows))
      ];
    focusCell({
      row,
      column: Math.max(0, Math.min(width - 1, at.column + across)),
    });
  }
  function commit(value: string, rows: number, across: number) {
    setEditing(null);
    if (value !== (table.rows[at.row]?.[at.column]?.value ?? ""))
      change(withCell(table, at.row, at.column, value));
    move(rows, across);
  }
  function onCellKey(event: KeyboardEvent) {
    const command = event.ctrlKey || event.metaKey;
    const steps: Record<string, [number, number]> = {
      ArrowDown: [1, 0],
      ArrowUp: [-1, 0],
      ArrowLeft: [0, -1],
      ArrowRight: [0, 1],
      PageDown: [20, 0],
      PageUp: [-20, 0],
    };
    const go = steps[event.key];
    if (command && event.key.toLowerCase() === "z") {
      event.preventDefault();
      if (event.shiftKey) step(redo, undo);
      else step(undo, redo);
    } else if (command && event.key.toLowerCase() === "c") {
      event.preventDefault();
      void navigator.clipboard.writeText(
        table.rows[at.row]?.[at.column]?.value ?? "",
      );
    } else if (command || event.altKey) return;
    else if (go) {
      event.preventDefault();
      move(...go);
    } else if (still) return;
    else if (event.key === "Enter" || event.key === "F2") {
      event.preventDefault();
      edit(table.rows[at.row]?.[at.column]?.value ?? "");
    } else if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      if (table.rows[at.row]?.[at.column]?.value)
        change(withCell(table, at.row, at.column, ""));
    } else if (event.key.length === 1) {
      event.preventDefault();
      edit(event.key);
    }
  }

  /** The row that Tab reaches: the current one, or else the first in sight. */
  const reached =
    at.row === 0 || items.some(({ index }) => shown[index] === at.row)
      ? at.row
      : (shown[virtualizer.range?.startIndex ?? items[0]?.index ?? 0] ?? 0);

  /** The current column, or the last one after it was deleted. */
  const reachedColumn = Math.min(at.column, Math.max(0, width - 1));

  function cell(row: number, column: number) {
    const value = table.rows[row]?.[column]?.value ?? "";
    const here = at.row === row && at.column === column;
    if (here && editing !== null)
      return (
        <textarea
          className="copper-csv-input"
          aria-label="Cell"
          // The user asked to edit this cell.
          ref={(element) => {
            if (element && document.activeElement !== element) {
              element.focus();
              element.setSelectionRange(
                element.value.length,
                element.value.length,
              );
            }
          }}
          rows={Math.min(6, editing.split("\n").length)}
          value={editing}
          onChange={(event) => setEditing(event.target.value)}
          onBlur={(event) => {
            if (event.target.value !== value)
              change(withCell(table, row, column, event.target.value));
            setEditing(null);
          }}
          onKeyDown={(event) => {
            event.stopPropagation();
            if (event.nativeEvent.isComposing) return;
            if (event.key === "Escape") {
              setEditing(null);
              focusCell({ row, column });
            } else if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              commit(event.currentTarget.value, 1, 0);
            } else if (event.key === "Tab") {
              event.preventDefault();
              commit(event.currentTarget.value, 0, event.shiftKey ? -1 : 1);
            }
          }}
        />
      );
    return (
      <button
        type="button"
        className="copper-csv-cell"
        data-cell={`${row}:${column}`}
        data-marked={
          result?.cells?.has(`${row}:${column}`) ||
          (added &&
            column >= added.from &&
            column < added.from + added.count) ||
          undefined
        }
        aria-description={
          result?.cells?.has(`${row}:${column}`)
            ? "Has spaces around its text"
            : undefined
        }
        tabIndex={row === reached && column === reachedColumn ? 0 : -1}
        title={value.length > 40 ? value : undefined}
        onFocus={() => setAt({ row, column })}
        onDoubleClick={() => {
          if (!still) edit(value);
        }}
        onKeyDown={onCellKey}
      >
        {value}
      </button>
    );
  }

  return (
    <div ref={frame} className="copper-csv">
      <div className="copper-file-view-tools">
        <label className="copper-file-filter">
          <Search size={13} aria-hidden="true" />
          <input
            type="search"
            aria-label="Filter rows"
            placeholder="Filter rows"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
          />
        </label>
        <button
          type="button"
          className="copper-text-button"
          disabled={still}
          onClick={() => {
            const row = table.rows.length;
            change(withRow(table, row));
            setFilter("");
            focusCell({ row, column: 0 });
          }}
        >
          <Plus size={13} aria-hidden="true" /> Row
        </button>
        <button
          type="button"
          className="copper-text-button"
          disabled={still}
          onClick={() =>
            change(withColumn(table, width, `Column ${width + 1}`))
          }
        >
          <Plus size={13} aria-hidden="true" /> Column
        </button>
        <CleanUpMenu
          disabled={still || body.length === 0}
          column={reachedColumn}
          onChoose={clean}
          onChosen={() => focusOn(".copper-csv-clean")}
        />
        <SettingsSelect
          aria-label="Separator"
          disabled={cleaning !== undefined}
          title="What stands between two cells in the file"
          value={table.delimiter}
          onChange={({ target }) => splitAt(target.value)}
        >
          {DELIMITERS.map(([sign, name]) => (
            <option key={sign} value={sign}>
              {name}
            </option>
          ))}
        </SettingsSelect>
        <span role="status">
          {filter.trim() || onlyMarked
            ? `${shown.length} of ${body.length} rows`
            : `${body.length} ${body.length === 1 ? "row" : "rows"}`}
        </span>
      </div>
      {cleaning && result ? (
        <CleanUpBar
          key={cleaning.kind}
          cleaning={cleaning}
          result={result}
          names={savedNames}
          filtered={Boolean(filter.trim())}
          readOnly={readOnly}
          onlyMarked={onlyMarked}
          onOnlyMarked={setOnlyMarked}
          onChange={setCleaning}
          onApply={() => endCleaning(true)}
          onCancel={() => endCleaning(false)}
        />
      ) : null}
      {summary ? (
        <ColumnSummaryCard
          key={`${summary.column}:${summary.stays}`}
          table={saved}
          column={summary.column}
          name={nameOf(saved, summary.column)}
          stays={summary.stays}
          place={summary.place}
          onPointerEnter={() => window.clearTimeout(rest.current)}
          onPointerLeave={() => restOn()}
          onClose={() => {
            setSummary(undefined);
            focusCell({ row: 0, column: summary.column });
          }}
        />
      ) : null}
      <div
        ref={host}
        className="copper-csv-scroll"
        // The card stands below its column, which moves away.
        onScroll={() => {
          if (summary && !summary.stays) setSummary(undefined);
        }}
      >
        <table
          aria-rowcount={shown.length + 1}
          style={{ width: 44 + widths.reduce((sum, size) => sum + size, 0) }}
        >
          <colgroup>
            <col style={{ width: 44 }} />
            {columns.map((column) => (
              <col key={column} style={{ width: widths[column] }} />
            ))}
          </colgroup>
          <thead>
            <tr>
              <th scope="col" aria-label="Row" />
              {columns.map((column) => (
                <th
                  key={column}
                  scope="col"
                  onPointerEnter={({ pointerType }) => {
                    if (pointerType === "mouse") restOn(column);
                  }}
                  onPointerLeave={() => restOn()}
                  aria-sort={
                    sorted?.column === column
                      ? sorted.down
                        ? "descending"
                        : "ascending"
                      : undefined
                  }
                >
                  {cell(0, column)}
                  <Menu
                    label={`Column ${head[column]?.value || column + 1}`}
                    trigger={
                      sorted?.column === column ? (
                        sorted.down ? (
                          <ArrowDown size={12} />
                        ) : (
                          <ArrowUp size={12} />
                        )
                      ) : (
                        "⋯"
                      )
                    }
                    items={[
                      ...(cleaning
                        ? []
                        : ([
                            [
                              "Summary",
                              () => summarize(column, true),
                              () => focusOn(".copper-column-summary"),
                            ],
                          ] as MenuItem[])),
                      // The new columns are not in the file yet.
                      ...(savedColumn(column) === undefined
                        ? []
                        : ([
                            ["Sort up", () => sortBy(column, false)],
                            ["Sort down", () => sortBy(column, true)],
                          ] as MenuItem[])),
                      ...(sort
                        ? ([
                            ["Order of the file", () => setSort(undefined)],
                          ] as MenuItem[])
                        : []),
                      ...(still
                        ? []
                        : ([
                            [
                              "Insert column before",
                              () => {
                                reshape(withColumn(table, column, ""));
                              },
                            ],
                            [
                              "Insert column after",
                              () => {
                                reshape(withColumn(table, column + 1, ""));
                              },
                            ],
                            [
                              "Delete column",
                              () => {
                                reshape(withoutColumn(table, column));
                              },
                            ],
                          ] as MenuItem[])),
                    ]}
                  />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {before > 0 ? (
              <tr>
                <td colSpan={width + 1} style={{ height: before }} />
              </tr>
            ) : null}
            {items.map((item) => {
              const row = shown[item.index];
              return (
                <tr
                  key={row}
                  aria-rowindex={item.index + 2}
                  data-marked={result?.rows?.has(row) || undefined}
                >
                  <th scope="row">
                    <Menu
                      label={
                        result?.rows?.has(row)
                          ? `Row ${row}, repeats an earlier row`
                          : `Row ${row}`
                      }
                      trigger={row}
                      disabled={still}
                      items={[
                        ["Insert row above", () => change(withRow(table, row))],
                        [
                          "Insert row below",
                          () => change(withRow(table, row + 1)),
                        ],
                        ["Delete row", () => change(withoutRow(table, row))],
                      ]}
                    />
                  </th>
                  {columns.map((column) => (
                    <td key={column}>{cell(row, column)}</td>
                  ))}
                </tr>
              );
            })}
            {after > 0 ? (
              <tr>
                <td colSpan={width + 1} style={{ height: after }} />
              </tr>
            ) : null}
          </tbody>
        </table>
        {width === 0 ? (
          <p className="copper-empty">This file is empty.</p>
        ) : null}
      </div>
    </div>
  );
}

type MenuItem = [
  label: string,
  run: () => void,
  /** Gives the focus to what it opens, once the menu has closed. */
  focus?: () => void,
];

const nameOf = (table: Csv, column: number) =>
  table.rows[0]?.[column]?.value.trim() || `Column ${column + 1}`;

function Menu({
  label,
  trigger,
  items,
  disabled,
}: {
  label: string;
  trigger: React.ReactNode;
  items: MenuItem[];
  disabled?: boolean;
}) {
  const next = useRef<() => void>(undefined);
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        className="copper-csv-menu"
        aria-label={label}
        disabled={disabled}
      >
        {trigger}
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          className="copper-menu"
          align="start"
          onCloseAutoFocus={(event) => {
            if (!next.current) return;
            event.preventDefault();
            next.current();
            next.current = undefined;
          }}
        >
          {items.map(([name, run, focus]) => (
            <DropdownMenu.Item
              key={name}
              className="copper-menu-item"
              onSelect={() => {
                next.current = focus;
                run();
              }}
            >
              {name}
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

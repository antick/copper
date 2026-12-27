import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { ChevronDown, Sparkle } from "lucide-react";
import { useId, useRef } from "react";
import {
  SettingsButton,
  SettingsSelect,
} from "@/features/settings/settings-controls";
import type { CsvTable } from "../../../shared/csv";
import {
  repeatedRows,
  splitColumn,
  trimCells,
  withoutRows,
} from "../../../shared/csv-clean";

/** What the user is about to change. Nothing is written before they agree. */
export type Cleaning =
  | { kind: "repeated"; columns: number[] | null }
  | { kind: "spaces" }
  | { kind: "split"; column: number; sign: string; own?: boolean };

export interface CleaningResult {
  /** The table as it becomes. */
  table: CsvTable;
  /** Rows that go away. */
  rows?: ReadonlySet<number>;
  /** Cells that change, as `row:column` of the table that is shown. */
  cells?: ReadonlySet<string>;
  /** Rows with one of these cells. */
  marked: ReadonlySet<number>;
  /** New columns, by their place in the table that becomes. */
  added?: { from: number; count: number };
}

export function cleaned(table: CsvTable, cleaning: Cleaning): CleaningResult {
  if (cleaning.kind === "repeated") {
    const rows = repeatedRows(table, cleaning.columns ?? undefined);
    return { table: withoutRows(table, rows), rows, marked: rows };
  }
  if (cleaning.kind === "spaces") {
    const { table: next, changed } = trimCells(table);
    return {
      table: next,
      cells: changed,
      marked: new Set([...changed].map((cell) => Number.parseInt(cell, 10))),
    };
  }
  const { table: next, added } = splitColumn(
    table,
    cleaning.column,
    cleaning.sign,
  );
  return {
    table: next,
    marked: new Set(),
    added: { from: cleaning.column + 1, count: added },
  };
}

const SIGNS = [
  [",", "Comma"],
  [";", "Semicolon"],
  [" ", "Space"],
  ["/", "Slash"],
  ["-", "Hyphen"],
  ["|", "Bar"],
  [":", "Colon"],
] as const;

export function CleanUpMenu({
  disabled,
  onChoose,
  onChosen,
  column,
}: {
  disabled: boolean;
  onChoose: (cleaning: Cleaning) => void;
  /** The menu has closed, and the bar with the choices can have the focus. */
  onChosen: () => void;
  /** The column that the user was in last. */
  column: number;
}) {
  const chosen = useRef(false);
  const choose = (cleaning: Cleaning) => {
    chosen.current = true;
    onChoose(cleaning);
  };
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger className="copper-text-button" disabled={disabled}>
        <Sparkle size={13} aria-hidden="true" /> Clean up
        <ChevronDown size={12} aria-hidden="true" />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          className="copper-menu"
          align="start"
          onCloseAutoFocus={(event) => {
            if (!chosen.current) return;
            chosen.current = false;
            event.preventDefault();
            onChosen();
          }}
        >
          <DropdownMenu.Item
            className="copper-menu-item"
            onSelect={() => choose({ kind: "repeated", columns: null })}
          >
            Remove repeated rows…
          </DropdownMenu.Item>
          <DropdownMenu.Item
            className="copper-menu-item"
            onSelect={() => choose({ kind: "spaces" })}
          >
            Trim spaces…
          </DropdownMenu.Item>
          <DropdownMenu.Item
            className="copper-menu-item"
            onSelect={() => choose({ kind: "split", column, sign: "," })}
          >
            Split a column…
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

const countOf = (count: number, what: string) =>
  `${count.toLocaleString()} ${what}${count === 1 ? "" : "s"}`;

/** Says what would change and asks before it does. */
export function CleanUpBar({
  cleaning,
  result,
  names,
  filtered,
  readOnly,
  onlyMarked,
  onOnlyMarked,
  onChange,
  onApply,
  onCancel,
}: {
  cleaning: Cleaning;
  result: CleaningResult;
  /** Names of the columns. */
  names: readonly string[];
  /** The filter hides some rows. */
  filtered: boolean;
  /** Someone can lock the file while the change is shown. */
  readOnly?: boolean;
  onlyMarked: boolean;
  onOnlyMarked: (only: boolean) => void;
  onChange: (cleaning: Cleaning) => void;
  onApply: () => void;
  onCancel: () => void;
}) {
  const id = useId();
  const rows = result.rows?.size ?? 0;
  const cells = result.cells?.size ?? 0;
  const added = result.added?.count ?? 0;
  const [title, text, apply] =
    cleaning.kind === "repeated"
      ? [
          "Remove repeated rows",
          rows
            ? `${countOf(rows, "row")} ${rows === 1 ? "repeats an earlier one" : "repeat earlier ones"}. The first of each stays.`
            : "No row repeats an earlier one.",
          `Remove ${countOf(rows, "row")}`,
        ]
      : cleaning.kind === "spaces"
        ? [
            "Trim spaces",
            cells
              ? `${countOf(cells, "cell")} ${cells === 1 ? "has" : "have"} spaces around the text.`
              : "No cell has spaces around its text.",
            `Trim ${countOf(cells, "cell")}`,
          ]
        : [
            "Split a column",
            added
              ? `${countOf(added, "new column")} beside “${names[cleaning.column]}”, which stays. Rows with fewer parts get empty cells.`
              : `No cell of “${names[cleaning.column]}” has this sign.`,
            `Add ${countOf(added, "column")}`,
          ];
  const any = rows + cells + added > 0;
  return (
    <section
      className="copper-csv-clean"
      aria-label={title}
      tabIndex={-1}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        onCancel();
      }}
    >
      {cleaning.kind === "repeated" ? (
        <fieldset>
          <legend>Compare</legend>
          <label>
            <input
              type="checkbox"
              checked={cleaning.columns === null}
              onChange={({ target }) =>
                onChange({
                  kind: "repeated",
                  columns: target.checked ? null : [0],
                })
              }
            />
            All columns
          </label>
          {cleaning.columns === null
            ? null
            : names.map((name, column) => {
                const columns = cleaning.columns ?? [];
                const on = columns.includes(column);
                return (
                  // biome-ignore lint/suspicious/noArrayIndexKey: a column is its place
                  <label key={column}>
                    <input
                      type="checkbox"
                      checked={on}
                      // Without any column, every row would be the same.
                      disabled={on && columns.length === 1}
                      onChange={() =>
                        onChange({
                          kind: "repeated",
                          columns: on
                            ? columns.filter((item) => item !== column)
                            : [...columns, column].sort((a, b) => a - b),
                        })
                      }
                    />
                    {name}
                  </label>
                );
              })}
        </fieldset>
      ) : cleaning.kind === "split" ? (
        <div className="copper-csv-split">
          <label htmlFor={`${id}-column`}>Column</label>
          <SettingsSelect
            id={`${id}-column`}
            value={cleaning.column}
            onChange={({ target }) =>
              onChange({ ...cleaning, column: Number(target.value) })
            }
          >
            {names.map((name, column) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: a column is its place
              <option key={column} value={column}>
                {name}
              </option>
            ))}
          </SettingsSelect>
          <label htmlFor={`${id}-sign`}>at</label>
          <SettingsSelect
            id={`${id}-sign`}
            value={cleaning.own ? "own" : cleaning.sign}
            onChange={({ target }) =>
              onChange(
                target.value === "own"
                  ? { ...cleaning, sign: "", own: true }
                  : { ...cleaning, sign: target.value, own: false },
              )
            }
          >
            {SIGNS.map(([sign, name]) => (
              <option key={sign} value={sign}>
                {name}
              </option>
            ))}
            <option value="own">Other text</option>
          </SettingsSelect>
          {cleaning.own ? (
            <input
              aria-label="Text to split at"
              autoFocus
              value={cleaning.sign}
              maxLength={20}
              onChange={({ target }) =>
                onChange({ ...cleaning, sign: target.value })
              }
            />
          ) : null}
        </div>
      ) : null}
      <p role="status">
        {text}
        {any && filtered
          ? " This changes all rows, also the ones that the filter hides."
          : ""}
      </p>
      <footer>
        {result.marked.size ? (
          <label>
            <input
              type="checkbox"
              checked={onlyMarked}
              onChange={({ target }) => onOnlyMarked(target.checked)}
            />
            Show only marked rows
          </label>
        ) : null}
        <button type="button" className="copper-text-button" onClick={onCancel}>
          Cancel
        </button>
        <SettingsButton disabled={!any || readOnly} onClick={onApply}>
          {any ? apply : "Apply"}
        </SettingsButton>
      </footer>
    </section>
  );
}

import { X } from "lucide-react";
import { useMemo } from "react";
import { IconButton } from "@/components/ui/icon-button";
import type { CsvTable } from "../../../shared/csv";
import {
  type ColumnKind,
  type ColumnSummary,
  summarizeColumn,
} from "../../../shared/csv-summary";
import "./column-summary.css";

const KINDS: Record<ColumnKind, string> = {
  number: "Number",
  date: "Date",
  "yes-no": "Yes or no",
  text: "Text",
  empty: "Empty",
};
const NOT: Record<ColumnKind, string> = {
  number: "Not a number",
  date: "Not a date",
  "yes-no": "Something else",
  text: "",
  empty: "",
};

const count = (value: number) => value.toLocaleString();

/** What a column holds, in all rows of the file. */
export function ColumnSummaryCard({
  table,
  column,
  name,
  /** Opened from the menu, so it stays until the user closes it. */
  stays,
  place,
  onClose,
  onPointerEnter,
  onPointerLeave,
}: {
  table: CsvTable;
  column: number;
  name: string;
  stays: boolean;
  /** Where the card stands in the view of the table. */
  place: { top: number; left: number };
  onClose: () => void;
  onPointerEnter?: () => void;
  onPointerLeave?: () => void;
}) {
  const summary = useMemo(
    () => summarizeColumn(table, column),
    [table, column],
  );
  return (
    <section
      className="copper-column-summary"
      aria-label={`Summary of ${name}`}
      tabIndex={-1}
      style={place}
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}
    >
      <header>
        <strong>{name}</strong>
        <span>{KINDS[summary.kind]}</span>
        {stays ? (
          <IconButton label="Close summary" onClick={onClose}>
            <X size={13} strokeWidth={1.75} />
          </IconButton>
        ) : null}
      </header>
      <Spread summary={summary} />
      <dl>
        {factsOf(summary).map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd title={value}>{value}</dd>
          </div>
        ))}
      </dl>
      {summary.common ? (
        <>
          <h3>Most common</h3>
          <ul>
            {summary.common.map((item) => (
              <li key={item.value}>
                <span title={item.value}>{item.value}</span>
                <em>{count(item.count)}</em>
                <i
                  aria-hidden="true"
                  style={{
                    width: `${(item.count / (summary.common?.[0].count ?? 1)) * 100}%`,
                  }}
                />
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <p>All {count(summary.rows)} rows of the file.</p>
    </section>
  );
}

function factsOf(summary: ColumnSummary): [string, string][] {
  const { kind, decimals = 0, percent } = summary;
  const amount = (value: number, digits: number) =>
    `${value.toLocaleString(undefined, { maximumFractionDigits: digits })}${percent ? "%" : ""}`;
  const [low, high] =
    kind === "number"
      ? ["Smallest", "Largest"]
      : kind === "date"
        ? ["Earliest", "Latest"]
        : ["First", "Last"];
  const facts: [string, string | undefined][] = [
    ["Values", count(summary.rows - summary.empty)],
    ["Empty", count(summary.empty)],
    [NOT[kind], summary.others ? count(summary.others) : undefined],
    ["Different", count(summary.different)],
    [low, summary.smallest],
    [high, summary.largest],
    [
      "Average",
      summary.average === undefined
        ? undefined
        : amount(summary.average, decimals + 2),
    ],
    [
      "Total",
      summary.total === undefined ? undefined : amount(summary.total, decimals),
    ],
  ];
  return facts.flatMap(([label, value]) =>
    label && value !== undefined ? [[label, value] as [string, string]] : [],
  );
}

/** Small bars that show where the numbers or dates of a column are. */
function Spread({ summary }: { summary: ColumnSummary }) {
  const { spread, kind, decimals = 0 } = summary;
  if (!spread || spread.length < 2) return null;
  const most = Math.max(...spread.map((part) => part.count));
  const label = (value: number) =>
    kind === "date"
      ? new Date(value).toISOString().slice(0, 10)
      : value.toLocaleString(undefined, {
          maximumFractionDigits: decimals + 1,
        });
  const partLabel = ({ from, to, count: found }: (typeof spread)[number]) =>
    `${label(from)}${to === from ? "" : ` to ${label(to)}`}: ${count(found)}`;
  const fullest = spread.find((part) => part.count === most);
  return (
    <div
      className="copper-column-spread"
      role="img"
      aria-label={`Spread in ${spread.length} parts. The most are at ${fullest ? partLabel(fullest) : ""}`}
    >
      {spread.map((part) => (
        <i
          key={part.from}
          title={partLabel(part)}
          style={{
            height: part.count
              ? `${Math.max(6, (part.count / most) * 100)}%`
              : 1,
          }}
        />
      ))}
    </div>
  );
}

import { FileText, SquareKanban } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { PassageHit } from "@/lib/copper/search";
import type { Passage } from "../../../shared/passage-search";
import "./passage-results.css";

/** Passages that show before the rest is behind a count. */
const SHOWN = 3;

export interface SearchRow {
  hit: PassageHit;
  passage?: Passage;
  /** Shows the other passages of the note. */
  more?: number;
}

const rowKey = ({ hit, passage, more }: SearchRow) =>
  `${hit.path}:${more ? "more" : passage ? (passage.item ?? passage.line) : ""}`;

/** One row for each note, passage and count, in the order of the arrow keys. */
export function searchRows(
  hits: readonly PassageHit[],
  open: ReadonlySet<string>,
): SearchRow[] {
  return hits.flatMap((hit): SearchRow[] => {
    const passages = hit.passages ?? [];
    const all = open.has(hit.path);
    // A count of one would take as much room as the passage.
    const shown =
      all || passages.length <= SHOWN + 1 ? passages : passages.slice(0, SHOWN);
    const rest = passages.length - shown.length;
    return [
      { hit },
      ...shown.map((passage) => ({ hit, passage })),
      ...(rest ? [{ hit, more: (hit.total ?? passages.length) - SHOWN }] : []),
    ];
  });
}

export function useSearchRows(hits: readonly PassageHit[]) {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const rows = useMemo(() => searchRows(hits, open), [hits, open]);
  return {
    rows,
    expand: (path: string) => setOpen((current) => new Set(current).add(path)),
  };
}

/** Notes and boards with the passages that match. */
export function PassageResults({
  rows,
  cursor,
  onChoose,
  onKeep,
}: {
  rows: readonly SearchRow[];
  cursor: number;
  onChoose: (row: SearchRow, index: number) => void;
  /** Opens a row in a tab that stays. */
  onKeep: (row: SearchRow) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the cursor moves the selection
  useEffect(() => {
    host.current
      ?.querySelector<HTMLElement>('[data-selected="true"]')
      ?.scrollIntoView?.({ block: "nearest" });
  }, [cursor, rows]);
  return (
    <div className="copper-scroll" ref={host} data-testid="search-passages">
      <ul className="copper-passages">
        {rows.map((row, index) => {
          const { hit, passage, more } = row;
          const selected = index === cursor;
          const Icon = hit.kind === "board" ? SquareKanban : FileText;
          const folder = hit.path.split("/").slice(0, -1).join("/");
          return (
            <li key={rowKey(row)}>
              <button
                type="button"
                className={
                  passage || more ? "copper-passage" : "copper-passage-note"
                }
                data-row-index={index}
                data-selected={selected}
                aria-current={selected || undefined}
                onClick={(event) => {
                  if (event.detail < 2) onChoose(row, index);
                }}
                onDoubleClick={() => !more && onKeep(row)}
              >
                {more ? (
                  <span className="copper-passage-more">
                    {more} more {more === 1 ? "match" : "matches"}
                  </span>
                ) : passage ? (
                  <>
                    <span className="copper-passage-text">
                      {passage.text.slice(0, passage.from)}
                      <mark>
                        {passage.text.slice(passage.from, passage.to)}
                      </mark>
                      {passage.text.slice(passage.to)}
                    </span>
                    <span className="copper-passage-place">
                      {[
                        passage.heading,
                        passage.line ? `Line ${passage.line}` : "",
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </>
                ) : (
                  <>
                    <Icon size={14} strokeWidth={1.75} aria-hidden />
                    <span className="copper-passage-title">
                      {hit.title || hit.path}
                    </span>
                    <span className="copper-passage-place">{folder}</span>
                    {(hit.total ?? 0) > 1 ? (
                      <span className="copper-passage-count">
                        {hit.total}
                        <span className="sr-only"> matches</span>
                      </span>
                    ) : null}
                  </>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

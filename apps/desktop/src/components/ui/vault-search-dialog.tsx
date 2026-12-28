import * as Dialog from "@radix-ui/react-dialog";
import { Search, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { IconButton } from "@/components/ui/icon-button";
import { Tooltip } from "@/components/ui/tooltip";
import { requestBoardItem } from "@/features/boards/board-item-requests";
import { requestNoteLine } from "@/features/editor/note-heading-requests";
import { requestPdfPage } from "@/features/library/pdf-page-requests";
import { FilterBuilder } from "@/features/search/filter-builder";
import { openSearchPage } from "@/features/search/open-search";
import { PassagePreview } from "@/features/search/passage-preview";
import {
  PassageResults,
  searchWords,
  useSearchRows,
} from "@/features/search/passage-results";
import { useNoteList, usePassages } from "@/features/search/queries";
import { SearchResults } from "@/features/search/search-results";
import type { PassageHit } from "@/lib/copper/search";
import { isExact, type SearchOptions } from "../../../shared/find-lines";
import { parseNoteQuery, textClauses } from "../../../shared/note-query";
import type { Passage } from "../../../shared/passage-search";

const NO_HITS: PassageHit[] = [];
const KINDS = [
  { id: "all", label: "All" },
  { id: "note", label: "Notes" },
  { id: "pdf", label: "PDFs" },
  { id: "board", label: "Boards" },
] as const;
const OPTIONS = [
  { id: "matchCase", label: "Match case", sign: "Aa" },
  { id: "wholeWord", label: "Whole word", sign: "ab|" },
  { id: "pattern", label: "Regular expression", sign: ".*" },
] as const;

export function VaultSearchDialog({
  open,
  onOpenChange,
  vaultId,
  selectedPath,
  onOpen,
  onPin,
  initialQuery,
  onSaveSearch,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  vaultId?: string;
  selectedPath?: string;
  onOpen: (path: string) => void;
  onPin: (path: string) => void;
  /** Replaces the search text each time the dialog opens with a value. */
  initialQuery?: string;
  onSaveSearch?: (query: string) => void;
}) {
  const browsing = useRef(false);
  const [index, setIndex] = useState(0);
  const [peek, setPeek] = useState(false);
  const [input, setInput] = useState("");
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const [options, setOptions] = useState<SearchOptions>({});
  const [filtering, setFiltering] = useState(false);
  /** The query that may match with any of its words. */
  const [anyFor, setAnyFor] = useState<string>();
  const [kind, setKind] = useState<(typeof KINDS)[number]["id"]>("all");
  const exact = isExact(options);
  const searching = Boolean(query.trim());
  const recent = useNoteList(vaultId, "all", "");
  const any = !exact && anyFor === query;
  const asked = any ? { ...options, any } : options;
  const found = usePassages(vaultId, query, asked);
  const parsed = parseNoteQuery(query);
  const words = textClauses(parsed).filter(({ not }) => !not);
  const canLoosen =
    !exact && !any && words.length > 1 && parsed.groups.length > 1;
  const hits = searching ? (found.data ?? NO_HITS) : NO_HITS;
  const count = (id: string) =>
    hits.filter((hit) => id === "all" || (hit.kind ?? "note") === id).length;
  // A kind that is gone from the results no longer filters them.
  const shownKind = count(kind) ? kind : "all";
  const { rows, expand } = useSearchRows(
    vaultId,
    query,
    asked,
    useMemo(
      () =>
        shownKind === "all"
          ? hits
          : hits.filter((hit) => (hit.kind ?? "note") === shownKind),
      [hits, shownKind],
    ),
  );
  const notes = recent.data ?? [];
  const rowCount = searching ? rows.length : notes.length;
  const row = searching ? (rows[index] ?? rows[0]) : undefined;
  const current = searching ? row?.hit : (notes[index] ?? notes[0]);
  function openResult(
    path: string,
    pin = false,
    passage: Passage | undefined = row?.hit.path === path
      ? (row.passage ?? row.hit.passages?.[0])
      : undefined,
  ) {
    if (vaultId && passage?.item) requestBoardItem(vaultId, path, passage.item);
    else if (vaultId && passage?.page)
      requestPdfPage({
        vaultId,
        path,
        page: passage.page,
        words: searchWords(query, passage, exact),
      });
    else if (vaultId && passage?.line)
      requestNoteLine(vaultId, path, {
        line: passage.line,
        raw: passage.match,
        column: passage.column,
        partial: true,
      });
    // A note can match by its name alone.
    else if (
      vaultId &&
      words.length &&
      !exact &&
      /\.(md|markdown)$/i.test(path)
    )
      requestNoteLine(vaultId, path, {
        line: 0,
        raw: words.map(({ value }) => value).join(" "),
        partial: true,
      });
    if (pin) onPin(path);
    else onOpen(path);
    if (pin) onOpenChange(false);
  }
  useEffect(() => {
    if (!open) {
      setPeek(false);
      browsing.current = false;
    }
    if (open && initialQuery !== undefined) {
      setIndex(0);
      setInput(initialQuery);
      setQuery(initialQuery);
    }
  }, [open, initialQuery]);

  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(input), 150);
    return () => window.clearTimeout(timer);
  }, [input]);

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="copper-search-overlay" />
        <Dialog.Content
          className="copper-vault-search"
          aria-describedby={undefined}
          onEscapeKeyDown={(event) => {
            if (peek) {
              event.preventDefault();
              setPeek(false);
              inputRef.current?.focus();
            }
          }}
          onKeyDown={(event) => {
            if (!current || input !== query || event.nativeEvent.isComposing)
              return;
            const typing = event.target === inputRef.current;
            if (
              typing &&
              (event.key === "ArrowDown" || event.key === "ArrowUp")
            ) {
              event.preventDefault();
              browsing.current = true;
              setIndex(
                Math.max(
                  0,
                  Math.min(
                    rowCount - 1,
                    index + (event.key === "ArrowDown" ? 1 : -1),
                  ),
                ),
              );
            } else if (typing && event.key === "Enter") {
              event.preventDefault();
              if (row?.more && !row.full) {
                expand(row.hit.path);
                return;
              }
              openResult(current.path, event.ctrlKey || event.metaKey);
              onOpenChange(false);
            } else if (
              event.key === " " &&
              ((typing && browsing.current) ||
                event.ctrlKey ||
                event.metaKey ||
                (!typing &&
                  (event.target as HTMLElement).closest("[data-row-index]")))
            ) {
              event.preventDefault();
              const target = (event.target as HTMLElement).closest<HTMLElement>(
                "[data-row-index]",
              );
              if (target) setIndex(Number(target.dataset.rowIndex));
              setPeek(!peek);
            }
          }}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            inputRef.current?.focus();
          }}
        >
          <div className="copper-vault-search-header">
            <Search size={16} strokeWidth={1.75} />
            <Dialog.Title>Search Vault</Dialog.Title>
            <Tooltip content="Close Vault search">
              <IconButton
                label="Close Vault search"
                onClick={() => onOpenChange(false)}
              >
                <X size={15} strokeWidth={1.75} />
              </IconButton>
            </Tooltip>
          </div>
          <div className="copper-vault-search-input">
            <Search size={15} strokeWidth={1.75} />
            <input
              ref={inputRef}
              value={input}
              aria-label="Search Vault"
              placeholder={
                options.pattern
                  ? "Search with a regular expression…"
                  : "Search notes, PDFs and boards…"
              }
              onChange={(event) => {
                browsing.current = false;
                setIndex(0);
                setInput(event.target.value);
              }}
            />
            <fieldset
              className="copper-search-options"
              aria-label="Search options"
            >
              {OPTIONS.map(({ id, label, sign }) => (
                <Tooltip key={id} content={label}>
                  <button
                    type="button"
                    aria-label={label}
                    aria-pressed={Boolean(options[id])}
                    onClick={() => {
                      setIndex(0);
                      setOptions((old) => ({ ...old, [id]: !old[id] }));
                      inputRef.current?.focus();
                    }}
                  >
                    {sign}
                  </button>
                </Tooltip>
              ))}
            </fieldset>
          </div>
          <div className="copper-vault-search-actions">
            {exact ? null : (
              <button
                className="copper-text-button"
                type="button"
                aria-expanded={filtering}
                onClick={() => setFiltering(!filtering)}
              >
                Filters
              </button>
            )}
            {current && (
              <button
                className="copper-text-button"
                type="button"
                title="Space on a result or Ctrl+Space in search"
                aria-pressed={peek}
                onClick={() => setPeek(!peek)}
              >
                Preview
              </button>
            )}
            {searching && !exact && found.data?.length ? (
              <button
                type="button"
                className="copper-text-button"
                onClick={() => {
                  openSearchPage(query.trim());
                  onOpenChange(false);
                }}
              >
                Read as page
              </button>
            ) : null}
            {onSaveSearch && input.trim() && !exact ? (
              <button
                type="button"
                className="copper-text-button"
                onClick={() => onSaveSearch(input.trim())}
              >
                Save as list
              </button>
            ) : null}
          </div>
          {filtering && !exact ? (
            <FilterBuilder
              vaultId={vaultId}
              query={input}
              onQuery={(text) => {
                setIndex(0);
                setInput(text);
              }}
              matches={searching ? found.data?.length : undefined}
            />
          ) : null}
          {searching && !exact && parsed.unread.length ? (
            <p className="copper-search-hint" role="status">
              Searching for {parsed.unread.join(", ")} as text. Copper doesn’t
              know this filter.
            </p>
          ) : null}
          {searching && KINDS.filter(({ id }) => count(id)).length > 2 ? (
            <fieldset
              className="copper-search-kinds"
              aria-label="Kinds of results"
            >
              {KINDS.filter(({ id }) => count(id)).map(({ id, label }) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={shownKind === id}
                  onClick={() => {
                    setIndex(0);
                    setKind(id);
                  }}
                >
                  {label} <span>{count(id)}</span>
                </button>
              ))}
            </fieldset>
          ) : null}
          {searching && found.leftOut ? (
            <p className="copper-search-hint" role="status">
              There is too much text in your PDFs, so not all of them were
              searched. Search without an option to look in all.
            </p>
          ) : null}
          <div
            className="copper-vault-search-results"
            data-peek={peek && !!current}
          >
            {searching && found.isError ? (
              <p className="copper-empty" role="alert">
                {found.error.message}
              </p>
            ) : (searching ? found.isPending : recent.isPending) ? (
              <p className="copper-empty" role="status">
                Searching…
              </p>
            ) : searching && !rows.length && canLoosen ? (
              <p className="copper-search-hint" role="status">
                Nothing has every word.
                <button
                  type="button"
                  className="copper-text-button"
                  onClick={() => {
                    setIndex(0);
                    setAnyFor(query);
                  }}
                >
                  Match any word
                </button>
              </p>
            ) : searching && rows.length ? (
              <PassageResults
                rows={rows}
                cursor={Math.min(index, rows.length - 1)}
                onChoose={(chosen, at) => {
                  setIndex(at);
                  if (chosen.more && !chosen.full) expand(chosen.hit.path);
                  else
                    openResult(
                      chosen.hit.path,
                      false,
                      chosen.passage ?? chosen.hit.passages?.[0],
                    );
                }}
                onKeep={({ hit }) => {
                  // The first click already navigated to this match.
                  onPin(hit.path);
                  onOpenChange(false);
                }}
              />
            ) : (
              <SearchResults
                vaultId={vaultId}
                notes={searching ? [] : notes}
                selectedPath={current?.path ?? selectedPath}
                cursor={index}
                onOpen={(path) => {
                  setIndex(notes.findIndex((n) => n.path === path));
                  openResult(path);
                }}
                onPin={(path) => openResult(path, true)}
                onDoubleClick={(path) => {
                  // The first click already navigated to this match.
                  onPin(path);
                  onOpenChange(false);
                }}
                emptyLabel={
                  query ? "No matching notes." : "Type to search the Vault."
                }
              />
            )}
            {peek && vaultId && current && (
              <PassagePreview
                note={current}
                vaultId={vaultId}
                query={query}
                at={row?.passage ?? row?.hit.passages?.[0]}
                onOpen={() => {
                  openResult(current.path);
                  onOpenChange(false);
                }}
              />
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

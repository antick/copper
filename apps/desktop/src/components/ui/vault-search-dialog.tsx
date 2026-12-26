import * as Dialog from "@radix-ui/react-dialog";
import { Search, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { IconButton } from "@/components/ui/icon-button";
import { Tooltip } from "@/components/ui/tooltip";
import { requestBoardItem } from "@/features/boards/board-item-requests";
import { requestNoteLine } from "@/features/editor/note-heading-requests";
import { PassagePreview } from "@/features/search/passage-preview";
import {
  PassageResults,
  useSearchRows,
} from "@/features/search/passage-results";
import { useNoteList, usePassages } from "@/features/search/queries";
import { SearchResults } from "@/features/search/search-results";
import type { PassageHit } from "@/lib/copper/search";
import { isExact, type SearchOptions } from "../../../shared/find-lines";
import type { Passage } from "../../../shared/passage-search";

const NO_HITS: PassageHit[] = [];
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
  const exact = isExact(options);
  const searching = Boolean(query.trim());
  const recent = useNoteList(vaultId, "all", "");
  const found = usePassages(vaultId, query, options);
  const { rows, expand } = useSearchRows(
    vaultId,
    query,
    options,
    searching ? (found.data ?? NO_HITS) : NO_HITS,
  );
  const notes = recent.data ?? [];
  const count = searching ? rows.length : notes.length;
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
      query.trim() &&
      !exact &&
      /\.(md|markdown)$/i.test(path)
    )
      requestNoteLine(vaultId, path, {
        line: 0,
        raw: query.trim(),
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
                    count - 1,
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
                  : "Search notes and boards…"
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
            {onSaveSearch && input.trim() && !exact ? (
              <button
                type="button"
                className="copper-text-button copper-vault-search-save"
                onClick={() => onSaveSearch(input.trim())}
              >
                Save as list
              </button>
            ) : null}
          </div>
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

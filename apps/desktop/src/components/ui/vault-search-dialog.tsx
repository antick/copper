import * as Dialog from "@radix-ui/react-dialog";
import { Search, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { IconButton } from "@/components/ui/icon-button";
import { Tooltip } from "@/components/ui/tooltip";
import { requestNoteLine } from "@/features/editor/note-heading-requests";
import { PassagePreview } from "@/features/search/passage-preview";
import { useNoteList } from "@/features/search/queries";
import { SearchResults } from "@/features/search/search-results";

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
  const results = useNoteList(vaultId, "all", query);

  const notes = results.data ?? [];
  const current = notes[index] ?? notes[0];
  function openResult(path: string, pin = false) {
    if (vaultId && query.trim() && /\.(md|markdown)$/i.test(path))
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
                    notes.length - 1,
                    index + (event.key === "ArrowDown" ? 1 : -1),
                  ),
                ),
              );
            } else if (typing && event.key === "Enter") {
              event.preventDefault();
              openResult(current.path, event.ctrlKey || event.metaKey);
              onOpenChange(false);
            } else if (
              event.key === " " &&
              ((typing && browsing.current) ||
                event.ctrlKey ||
                event.metaKey ||
                (!typing &&
                  (event.target as HTMLElement).closest(".copper-note-row")))
            ) {
              event.preventDefault();
              const row = (event.target as HTMLElement).closest<HTMLElement>(
                ".copper-note-row",
              );
              if (row) setIndex(Number(row.dataset.rowIndex));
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
              placeholder="Search titles and note contents…"
              onChange={(event) => {
                browsing.current = false;
                setIndex(0);
                setInput(event.target.value);
              }}
            />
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
            {onSaveSearch && input.trim() ? (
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
            {results.isPending ? (
              <p className="copper-empty" role="status">
                Searching…
              </p>
            ) : (
              <SearchResults
                vaultId={vaultId}
                notes={results.data ?? []}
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

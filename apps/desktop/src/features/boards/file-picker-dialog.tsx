import { useMemo, useRef, useState } from "react";
import { SettingsDialog } from "@/features/settings/settings-dialog";

const ADDABLE = /\.(md|markdown|pdf|png|jpe?g|gif|webp|bmp)$/i;

/** Picks a note, PDF or image from the Vault to place on a board. */
export function FilePickerDialog({
  paths,
  onPick,
  onClose,
}: {
  paths: string[];
  onPick: (path: string) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const matches = useMemo(() => {
    const lower = query.trim().toLowerCase();
    return paths
      .filter((path) => ADDABLE.test(path))
      .filter((path) => !lower || path.toLowerCase().includes(lower))
      .slice(0, 50);
  }, [paths, query]);
  return (
    <SettingsDialog
      title="Add a file to the board"
      description="Notes, PDFs and images from this Vault."
      open
      initialFocusRef={input}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <form
        className="copper-board-picker"
        onSubmit={(event) => {
          event.preventDefault();
          const first = matches[0];
          if (first) onPick(first);
        }}
      >
        <input
          ref={input}
          type="search"
          aria-label="Find a file"
          placeholder="Find a file"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <ul aria-label="Files">
          {matches.map((path) => (
            <li key={path}>
              <button type="button" onClick={() => onPick(path)}>
                <span>{path.split("/").at(-1)}</span>
                <span className="copper-board-picker-path">{path}</span>
              </button>
            </li>
          ))}
          {matches.length === 0 ? (
            <li className="copper-empty">No matching files.</li>
          ) : null}
        </ul>
      </form>
    </SettingsDialog>
  );
}

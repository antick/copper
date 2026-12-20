import { Search, X } from "lucide-react";
import { forwardRef, useEffect, useState } from "react";

/**
 * Owns the search text and reports it after a short pause, so typing does
 * not re-render the timeline on every key.
 */
export const JournalSearchField = forwardRef<
  HTMLInputElement,
  { onQueryChange: (query: string) => void }
>(function JournalSearchField({ onQueryChange }, ref) {
  const [value, setValue] = useState("");
  useEffect(() => {
    const timer = window.setTimeout(() => onQueryChange(value), 120);
    return () => window.clearTimeout(timer);
  }, [value, onQueryChange]);
  return (
    <label className="copper-task-search copper-journal-search">
      <Search size={14} aria-hidden />
      <input
        ref={ref}
        type="search"
        aria-label="Search entries"
        placeholder="Search entries…"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            setValue("");
            event.currentTarget.blur();
          }
        }}
      />
      {value ? (
        <button
          type="button"
          className="copper-journal-search-clear"
          aria-label="Clear search"
          onClick={() => setValue("")}
        >
          <X size={13} aria-hidden />
        </button>
      ) : (
        <kbd aria-hidden>/</kbd>
      )}
    </label>
  );
});

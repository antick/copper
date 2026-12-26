import { ChevronRight, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { showNotice } from "@/components/shell/notice";
import { useDrawingFile } from "@/features/boards/use-drawing-file";
import { DataFileState } from "@/features/data-files/data-file-state";
import {
  type DataEntry,
  entriesOf,
  isBranch,
  matchingPlaces,
  readData,
  shortValue,
} from "@/features/data-files/data-value";
import { messageOf } from "@/lib/message-of";

/** Branches with more entries than this show them in steps. */
const STEP = 200;

/** Shows a JSON or YAML file as a tree to look through. */
export function DataTree({ vaultId, path }: { vaultId: string; path: string }) {
  const file = useDrawingFile(vaultId, path);
  return (
    <DataFileState file={file} path={path}>
      {(contents) => <Tree contents={contents} path={path} />}
    </DataFileState>
  );
}

function Tree({ contents, path }: { contents: string; path: string }) {
  const read = useMemo(() => {
    try {
      return { value: readData(path, contents) };
    } catch (cause) {
      return { error: messageOf(cause) };
    }
  }, [contents, path]);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const matches = useMemo(
    () =>
      query.trim() && "value" in read
        ? matchingPlaces(read.value, query)
        : undefined,
    [query, read],
  );
  if ("error" in read)
    return (
      <div className="copper-image-state" role="alert">
        <strong>This file can’t be shown as a tree</strong>
        <span>{read.error}</span>
        <span>Use Text to see and correct it.</span>
      </div>
    );
  const root = read.value;
  return (
    <div className="copper-data-tree">
      <div className="copper-file-view-tools">
        <label className="copper-file-filter">
          <Search size={13} aria-hidden="true" />
          <input
            type="search"
            aria-label="Find in this file"
            placeholder="Find a key or value"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <button
          type="button"
          className="copper-text-button"
          onClick={() => setOpen(new Set())}
        >
          Close all
        </button>
        <span role="status">
          {matches
            ? matches.size
              ? ""
              : "Nothing matches."
            : shortValue(root)}
        </span>
      </div>
      <div className="copper-data-scroll">
        {isBranch(root) ? (
          <Branch
            value={root}
            place=""
            open={open}
            matches={matches}
            onToggle={(place) =>
              setOpen((current) => {
                const next = new Set(current);
                if (!next.delete(place)) next.add(place);
                return next;
              })
            }
          />
        ) : (
          <p className="copper-data-value">{shortValue(root)}</p>
        )}
      </div>
    </div>
  );
}

interface BranchProps {
  open: ReadonlySet<string>;
  matches?: ReadonlySet<string>;
  onToggle: (place: string) => void;
}

function Branch({
  value,
  place,
  ...rest
}: { value: object; place: string } & BranchProps) {
  const [limit, setLimit] = useState(STEP);
  const entries = entriesOf(value, place).filter(
    (entry) => !rest.matches || rest.matches.has(entry.place),
  );
  return (
    <ul>
      {entries.slice(0, limit).map((entry) => (
        <Entry key={entry.key} entry={entry} {...rest} />
      ))}
      {entries.length > limit ? (
        <li>
          <button
            type="button"
            className="copper-text-button"
            onClick={() => setLimit(limit + STEP)}
          >
            Show {Math.min(STEP, entries.length - limit)} more
          </button>
        </li>
      ) : null}
    </ul>
  );
}

function Entry({ entry, ...rest }: { entry: DataEntry } & BranchProps) {
  const { key, place, value } = entry;
  const branch = isBranch(value);
  const expanded =
    branch && (rest.matches !== undefined || rest.open.has(place));
  return (
    <li>
      <div className="copper-data-row">
        {branch ? (
          <button
            type="button"
            className="copper-data-key"
            aria-expanded={expanded}
            onClick={() => rest.onToggle(place)}
          >
            <ChevronRight size={12} aria-hidden="true" />
            {key}
          </button>
        ) : (
          <span className="copper-data-key">{key}</span>
        )}
        <span
          className="copper-data-value"
          data-type={value === null ? "null" : branch ? "branch" : typeof value}
        >
          {shortValue(value)}
        </span>
        <button
          type="button"
          className="copper-text-button"
          aria-label={`Copy address of ${key}`}
          title={place}
          onClick={() => {
            void navigator.clipboard.writeText(place);
            showNotice({ text: `Copied “${place}”.` });
          }}
        >
          Copy address
        </button>
      </div>
      {expanded ? <Branch value={value} place={place} {...rest} /> : null}
    </li>
  );
}

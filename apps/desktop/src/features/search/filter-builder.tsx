import { Plus, X } from "lucide-react";
import { useRef, useState } from "react";
import { SuggestInput, type Suggestion } from "@/components/ui/suggest-input";
import { useVaultTree } from "@/features/file-tree/queries";
import type { FileTreeNode } from "@/features/file-tree/types";
import { usePropertyUses } from "@/features/note-views/queries";
import { useNoteList } from "@/features/search/queries";
import { useTags } from "@/features/tags/queries";
import { fileStem } from "@/lib/paths";
import {
  type DateTest,
  formatClause,
  formatNoteQuery,
  HAS_VALUES,
  type HasValue,
  type NoteQuery,
  type PropertyTest,
  parseNoteQuery,
  type QueryClause,
} from "../../../shared/note-query";
import "./filter-builder.css";

const KINDS = [
  { id: "text", label: "Text" },
  { id: "tag", label: "Tag" },
  { id: "folder", label: "Folder" },
  { id: "name", label: "Note name" },
  { id: "heading", label: "Under heading" },
  { id: "prop", label: "Property" },
  { id: "has", label: "Has" },
  { id: "date", label: "Changed" },
  { id: "links-to", label: "Links to" },
  { id: "linked-from", label: "Linked from" },
] as const;
type Kind = (typeof KINDS)[number]["id"];

const HAS_LABELS: Record<HasValue, string> = {
  todo: "an open to-do",
  done: "a finished to-do",
  link: "a link",
  image: "a picture",
  tag: "a tag",
  property: "a property",
};
const PROPERTY_TESTS: { id: PropertyTest; label: string }[] = [
  { id: "exists", label: "is set" },
  { id: "=", label: "is" },
  { id: "!=", label: "is not" },
  { id: "~", label: "contains" },
  { id: "<", label: "is less than" },
  { id: "<=", label: "is at most" },
  { id: ">", label: "is more than" },
  { id: ">=", label: "is at least" },
];
const DATE_TESTS: { id: DateTest; label: string }[] = [
  { id: "changed", label: "in the last" },
  { id: "on", label: "on" },
  { id: "before", label: "before" },
  { id: "after", label: "after" },
];
const SPANS = [
  { id: "1d", label: "day" },
  { id: "7d", label: "week" },
  { id: "1m", label: "month" },
  { id: "1y", label: "year" },
];
const SORTS = [
  { id: "", label: "Best match" },
  { id: "-changed", label: "Newest change" },
  { id: "changed", label: "Oldest change" },
  { id: "title", label: "Title, A to Z" },
  { id: "-title", label: "Title, Z to A" },
];

function emptyClause(kind: Kind): QueryClause {
  if (kind === "text") return { kind, not: false, value: "", phrase: false };
  if (kind === "prop")
    return { kind, not: false, name: "", test: "=", value: "" };
  if (kind === "has") return { kind, not: false, value: "todo" };
  if (kind === "date")
    return { kind, not: false, test: "changed", value: "7d" };
  return { kind, not: false, value: "" };
}

const isComplete = (clause: QueryClause) =>
  clause.kind === "prop"
    ? Boolean(clause.name.trim() && (clause.test === "exists" || clause.value))
    : Boolean(clause.value.trim());

interface Row {
  id: number;
  group: QueryClause[];
}

function folderPaths(node: FileTreeNode | undefined): string[] {
  return (node?.children ?? []).flatMap((child) =>
    child.kind === "directory" ? [child.path, ...folderPaths(child)] : [],
  );
}

/** Builds a search from conditions and writes it into the search field. */
export function FilterBuilder({
  vaultId,
  query,
  onQuery,
  matches,
}: {
  vaultId?: string;
  query: string;
  onQuery: (query: string) => void;
  /** How many notes match now. */
  matches?: number;
}) {
  const nextId = useRef(0);
  const written = useRef(query);
  const read = (text: string): { rows: Row[]; sort: NoteQuery["sort"] } => {
    const { groups, sort } = parseNoteQuery(text);
    return {
      rows: groups.map((group) => ({ id: nextId.current++, group })),
      sort,
    };
  };
  const [state, setState] = useState(() => read(query));
  // Typing in the field changes the rows, but a row being written stays.
  if (written.current !== query) {
    written.current = query;
    setState(read(query));
  }

  function change(next: typeof state) {
    setState(next);
    const text = formatNoteQuery({
      groups: next.rows
        .map(({ group }) => group)
        .filter((group) => group.every(isComplete)),
      sort: next.sort,
      unread: [],
    });
    written.current = text;
    onQuery(text);
  }
  const setClause = (id: number, clause: QueryClause) =>
    change({
      ...state,
      rows: state.rows.map((row) =>
        row.id === id ? { ...row, group: [clause] } : row,
      ),
    });

  const { sort } = state;
  const order = sort ? `${sort.descending ? "-" : ""}${sort.field}` : "";
  return (
    <section className="copper-filter-builder" aria-label="Search filters">
      {state.rows.map(({ id, group }, at) => (
        <fieldset key={id} aria-label={`Condition ${at + 1}`}>
          {group.length > 1 ? (
            <span className="copper-filter-either">
              {group.map(formatClause).join(" or ")}
            </span>
          ) : (
            <ClauseFields
              vaultId={vaultId}
              clause={group[0]}
              onChange={(clause) => setClause(id, clause)}
            />
          )}
          <button
            type="button"
            aria-label={`Remove condition ${at + 1}`}
            onClick={() =>
              change({
                ...state,
                rows: state.rows.filter((row) => row.id !== id),
              })
            }
          >
            <X size={13} aria-hidden />
          </button>
        </fieldset>
      ))}
      <footer>
        <button
          type="button"
          className="copper-text-button"
          onClick={() =>
            setState({
              ...state,
              rows: [
                ...state.rows,
                { id: nextId.current++, group: [emptyClause("tag")] },
              ],
            })
          }
        >
          <Plus size={13} aria-hidden /> Add condition
        </button>
        <label>
          Order
          <select
            value={order}
            onChange={(event) => {
              const field = event.target.value;
              change({
                ...state,
                sort: field
                  ? {
                      field: field.replace(/^-/, ""),
                      descending: field.startsWith("-"),
                    }
                  : undefined,
              });
            }}
          >
            {SORTS.map(({ id, label }) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
            {SORTS.some(({ id }) => id === order) ? null : (
              <option value={order}>By {sort?.field}</option>
            )}
          </select>
        </label>
        <span role="status">
          {matches === undefined
            ? ""
            : `${matches} ${matches === 1 ? "match" : "matches"}`}
        </span>
      </footer>
    </section>
  );
}

function ClauseFields({
  vaultId,
  clause,
  onChange,
}: {
  vaultId?: string;
  clause: QueryClause;
  onChange: (clause: QueryClause) => void;
}) {
  const suggestions = useSuggestions(vaultId, clause);
  const text = (value: string, label: string, set: (next: string) => void) => (
    <SuggestInput
      aria-label={label}
      placeholder={label}
      value={value}
      onValue={set}
      suggestions={suggestions}
    />
  );
  return (
    <>
      <select
        aria-label="Include or leave out"
        value={clause.not ? "not" : "is"}
        onChange={(event) =>
          onChange({ ...clause, not: event.target.value === "not" })
        }
      >
        <option value="is">With</option>
        <option value="not">Without</option>
      </select>
      <select
        aria-label="Kind of condition"
        value={clause.kind}
        onChange={(event) =>
          onChange({
            ...emptyClause(event.target.value as Kind),
            not: clause.not,
          })
        }
      >
        {KINDS.map(({ id, label }) => (
          <option key={id} value={id}>
            {label}
          </option>
        ))}
      </select>
      {clause.kind === "has" ? (
        <select
          aria-label="What it has"
          value={clause.value}
          onChange={(event) =>
            onChange({ ...clause, value: event.target.value as HasValue })
          }
        >
          {HAS_VALUES.map((value) => (
            <option key={value} value={value}>
              {HAS_LABELS[value]}
            </option>
          ))}
        </select>
      ) : clause.kind === "date" ? (
        <>
          <select
            aria-label="When"
            value={clause.test}
            onChange={(event) => {
              const test = event.target.value as DateTest;
              onChange({
                ...clause,
                test,
                value: test === "changed" ? "7d" : "today",
              });
            }}
          >
            {DATE_TESTS.map(({ id, label }) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
          {clause.test === "changed" ? (
            <select
              aria-label="How long ago"
              value={clause.value}
              onChange={(event) =>
                onChange({ ...clause, value: event.target.value })
              }
            >
              {SPANS.map(({ id, label }) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
              {SPANS.some(({ id }) => id === clause.value) ? null : (
                <option value={clause.value}>{clause.value}</option>
              )}
            </select>
          ) : (
            <input
              type="date"
              aria-label="Day"
              value={/^\d/.test(clause.value) ? clause.value : ""}
              onChange={(event) =>
                onChange({ ...clause, value: event.target.value || "today" })
              }
            />
          )}
        </>
      ) : clause.kind === "prop" ? (
        <>
          <PropertyName
            vaultId={vaultId}
            value={clause.name}
            onValue={(name) => onChange({ ...clause, name })}
          />
          <select
            aria-label="Test"
            value={clause.test}
            onChange={(event) =>
              onChange({ ...clause, test: event.target.value as PropertyTest })
            }
          >
            {PROPERTY_TESTS.map(({ id, label }) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
          {clause.test === "exists"
            ? null
            : text(clause.value, "Value", (value) =>
                onChange({ ...clause, value }),
              )}
        </>
      ) : (
        text(
          clause.value,
          KINDS.find(({ id }) => id === clause.kind)?.label ?? "Value",
          (value) => onChange({ ...clause, value } as QueryClause),
        )
      )}
      {clause.kind === "text" ? (
        <label className="copper-filter-phrase">
          <input
            type="checkbox"
            checked={clause.phrase}
            onChange={(event) =>
              onChange({ ...clause, phrase: event.target.checked })
            }
          />
          Exact
        </label>
      ) : null}
    </>
  );
}

function PropertyName({
  vaultId,
  value,
  onValue,
}: {
  vaultId?: string;
  value: string;
  onValue: (value: string) => void;
}) {
  const uses = usePropertyUses(vaultId);
  return (
    <SuggestInput
      aria-label="Property"
      placeholder="Property"
      value={value}
      onValue={onValue}
      suggestions={uses.map(({ name, count }) => ({
        value: name,
        detail: String(count),
      }))}
    />
  );
}

/** Values of the Vault that fit a condition. */
function useSuggestions(
  vaultId: string | undefined,
  clause: QueryClause,
): Suggestion[] {
  const { kind } = clause;
  const tags = useTags(vaultId, kind === "tag");
  const tree = useVaultTree(vaultId);
  const notes = useNoteList(vaultId, "all", "");
  const uses = usePropertyUses(vaultId, kind === "prop");
  if (kind === "tag")
    return (tags.data ?? []).map(({ tag, count }) => ({
      value: tag,
      detail: String(count),
    }));
  if (kind === "folder")
    return folderPaths(tree.data).map((value) => ({ value }));
  if (kind === "name" || kind === "links-to" || kind === "linked-from")
    return (notes.data ?? []).map(({ path }) => ({
      value: fileStem(path),
      detail: path,
    }));
  if (kind === "prop")
    return (
      uses
        .find(({ name }) => name === clause.name)
        ?.values.map(({ value }) => ({ value })) ?? []
    );
  return [];
}

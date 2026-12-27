import {
  formatClause,
  formatNoteQuery,
  parseNoteQuery,
  type QueryClause,
} from "./note-query";

/** A fenced `query` block: a search on its first lines, then how to show it. */
export const LIVE_LIST_LANGUAGE = "query";
export const LIVE_LIST_SHOWS = ["list", "todos", "table", "board"] as const;
export type LiveListShow = (typeof LIVE_LIST_SHOWS)[number];

export interface LiveList {
  query: string;
  show: LiveListShow;
  columns?: string[];
  group?: string;
  limit: number;
  /** Lines that Copper can't read, to say so instead of ignoring them. */
  problems: string[];
}

export const LIVE_LIST_LIMIT = 50;
const MAX_LIMIT = 500;
const OPTION = /^(show|columns|group|limit)\s*:\s*(.*)$/i;

export function parseLiveList(source: string): LiveList {
  const list: LiveList = {
    query: "",
    show: "list",
    limit: LIVE_LIST_LIMIT,
    problems: [],
  };
  const words: string[] = [];
  for (const raw of source.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    const [, name, value = ""] = OPTION.exec(line) ?? [];
    switch (name?.toLowerCase()) {
      case undefined:
        words.push(line);
        break;
      case "show": {
        const show = LIVE_LIST_SHOWS.find((item) => item === value);
        if (show) list.show = show;
        else list.problems.push(line);
        break;
      }
      case "columns":
        list.columns = value
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean);
        break;
      case "group":
        if (value) list.group = value;
        break;
      default: {
        const limit = Number(value);
        if (Number.isInteger(limit) && limit > 0)
          list.limit = Math.min(limit, MAX_LIMIT);
        else list.problems.push(line);
      }
    }
  }
  list.query = words.join(" ");
  // The checkbox is what the list is about.
  if (list.show === "todos" && !/\bhas:(?:todo|done)\b/.test(list.query))
    list.query = `${list.query} has:todo`.trim();
  return list;
}

/** The to-dos that a list shows, in the order of its notes. */
export function listedTodos<
  Todo extends { path: string; line: number; done: boolean },
>(todos: readonly Todo[], query: string, paths: readonly string[]): Todo[] {
  const has = parseNoteQuery(query)
    .groups.flat()
    .flatMap((clause) =>
      clause.kind === "has" && !clause.not ? [clause.value] : [],
    );
  const order = new Map(paths.map((path, at) => [path, at]));
  return todos
    .filter(
      (todo) =>
        order.has(todo.path) && has.includes(todo.done ? "done" : "todo"),
    )
    .sort(
      (a, b) =>
        (order.get(a.path) ?? 0) - (order.get(b.path) ?? 0) || a.line - b.line,
    );
}

interface ViewLike {
  query: string;
  view?: string;
  groupBy?: string;
  sortBy?: string;
  descending?: boolean;
  columns?: string[];
  filters?: { property: string; test: string; value: string }[];
}

/** A filter of a saved view, in the search language. */
function filterClause(filter: {
  property: string;
  test: string;
  value: string;
}): string {
  const { property, test } = filter;
  const value = filter.value.trim();
  const empty = test === "empty" || test === "not-empty";
  if (!empty && !value) return "";
  const not = test === "is-not" || test === "empty";
  const clause = ((): QueryClause => {
    if (property === "tags")
      return empty
        ? { kind: "has", not, value: "tag" }
        : { kind: "tag", not, value };
    if (property === "folder" && !empty) return { kind: "folder", not, value };
    if (property === "updated" && !empty)
      return {
        kind: "date",
        not,
        test: test === "before" || test === "after" ? test : "on",
        value,
      };
    if (property === "title" && !empty) return { kind: "name", not, value };
    return {
      kind: "prop",
      not,
      name: property,
      test: empty
        ? "exists"
        : test === "contains"
          ? "~"
          : test === "before"
            ? "<"
            : test === "after"
              ? ">"
              : "=",
      value: empty ? "" : value,
    };
  })();
  return formatClause(clause);
}

/** A saved view as a block, so it can live in a note and travel with it. */
export function liveListOf(view: ViewLike): string {
  const field = view.sortBy === "updated" ? "changed" : view.sortBy;
  const sort = field && { field, descending: Boolean(view.descending) };
  const query = [
    view.query.trim(),
    ...(view.filters ?? []).map(filterClause),
    sort ? formatNoteQuery({ groups: [], sort, unread: [] }) : "",
  ]
    .filter(Boolean)
    .join(" ");
  return [
    `\`\`\`${LIVE_LIST_LANGUAGE}`,
    query || "sort:-changed",
    `show: ${view.view ?? "list"}`,
    ...(view.columns?.length ? [`columns: ${view.columns.join(", ")}`] : []),
    ...(view.groupBy ? [`group: ${view.groupBy}`] : []),
    "```",
  ].join("\n");
}

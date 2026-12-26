import { describe, expect, it } from "vitest";
import {
  normalizeFolderStyles,
  renameFolderStyles,
} from "@/lib/copper/folder-styles";
import {
  applyNoteView,
  columnValue,
  groupNotes,
  type NoteFilter,
  type NoteRecord,
  normalizeNoteView,
  propertyUses,
} from "@/lib/copper/note-views";
import {
  normalizeSavedSearches,
  renameSearchFolders,
  renameSearchProperty,
} from "@/lib/copper/saved-searches";

const note = (
  path: string,
  properties: NoteRecord["properties"] = {},
  tags: string[] = [],
  mtimeNs = 0,
): NoteRecord => ({
  path,
  title: path.split("/").at(-1)?.replace(".md", "") ?? path,
  snippet: "",
  tags,
  mtimeNs,
  properties,
});
const notes = [
  note(
    "Trips/Lisbon.md",
    { status: "active", date: "2027-04-12", cost: 9 },
    ["travel"],
    3,
  ),
  note("Trips/2026/Porto.md", { status: "done", cost: 10 }, ["travel"], 2),
  note("Home/Kitchen.md", { status: "Active", date: "2027-01-18" }, [], 1),
  note("Loose.md", {}, [], 4),
];
const titles = (filters: NoteFilter[]) =>
  applyNoteView(notes, { filters }).map(({ title }) => title);

describe("filters", () => {
  it.each<[NoteFilter, string[]]>([
    [
      { property: "status", test: "is", value: "active" },
      ["Lisbon", "Kitchen"],
    ],
    [
      { property: "status", test: "is-not", value: "active" },
      ["Loose", "Porto"],
    ],
    [{ property: "folder", test: "is", value: "trips" }, ["Lisbon", "Porto"]],
    [
      { property: "tags", test: "contains", value: "trav" },
      ["Lisbon", "Porto"],
    ],
    [{ property: "date", test: "before", value: "2027-02-01" }, ["Kitchen"]],
    [{ property: "date", test: "after", value: "2027-02-01" }, ["Lisbon"]],
    [{ property: "date", test: "empty", value: "" }, ["Loose", "Porto"]],
    [{ property: "date", test: "not-empty", value: "" }, ["Lisbon", "Kitchen"]],
    [
      { property: "status", test: "is", value: " " },
      ["Loose", "Lisbon", "Porto", "Kitchen"],
    ],
  ])("%o", (filter, expected) => {
    expect(titles([filter])).toEqual(expected);
  });
  it("needs every filter to match", () => {
    expect(
      titles([
        { property: "status", test: "is", value: "active" },
        { property: "folder", test: "is", value: "Home" },
      ]),
    ).toEqual(["Kitchen"]);
  });
});

it("sorts numbers as numbers and keeps empty values last", () => {
  const sorted = (descending: boolean) =>
    applyNoteView(notes, { sortBy: "cost", descending }).map(
      ({ title }) => title,
    );
  expect(sorted(false).slice(0, 2)).toEqual(["Lisbon", "Porto"]);
  expect(sorted(true).slice(0, 2)).toEqual(["Porto", "Lisbon"]);
});

it("groups in the order of the work, with notes without a value last", () => {
  expect(
    groupNotes([...notes, note("Idea.md", { status: "draft" })], "status").map(
      ({ value }) => value,
    ),
  ).toEqual(["draft", "active", "Active", "done", ""]);
});

it("keeps columns that were seen before", () => {
  expect(
    groupNotes([], "status", ["done", "draft"]).map(({ value }) => value),
  ).toEqual(["draft", "done"]);
});

it("counts property names and values", () => {
  const [status] = propertyUses(notes);
  expect(status).toEqual({
    name: "status",
    count: 3,
    values: [
      { value: "active", count: 1 },
      { value: "Active", count: 1 },
      { value: "done", count: 1 },
    ].sort((a, b) => a.value.localeCompare(b.value)),
  });
});

it("keeps only the well-formed parts of a stored view", () => {
  expect(
    normalizeNoteView({
      view: "graph",
      sortBy: 3,
      columns: ["a", "a", 1],
      filters: [
        null,
        { property: "a", test: "no" },
        { property: "b", test: "is" },
      ],
    }),
  ).toEqual({
    columns: ["a"],
    filters: [{ property: "b", test: "is", value: "" }],
  });
});

it("keeps a view without a query but drops an empty search", () => {
  const saved = normalizeSavedSearches([
    { id: "1", name: "Plans", query: "", view: "board" },
    { id: "2", name: "Empty", query: " " },
  ]);
  expect(saved).toEqual([{ id: "1", name: "Plans", query: "", view: "board" }]);
});

it("follows renamed folders", () => {
  const [search] = renameSearchFolders(
    [
      {
        id: "1",
        name: "x",
        query: "",
        filters: [{ property: "folder", test: "is", value: "Trips/2026" }],
      },
    ],
    "Trips",
    "Travel",
  );
  expect(search?.filters?.[0]?.value).toBe("Travel/2026");
  const styles = normalizeFolderStyles({
    Trips: { icon: "compass", color: "red", extra: 1 },
    "Trips/2026": { color: "pink" },
    Tripsy: { color: "blue" },
  });
  expect(renameFolderStyles(styles, "Trips", "Travel")).toEqual({
    Travel: { icon: "compass", color: "red" },
    Tripsy: { color: "blue" },
  });
});

it("gives a column's value the type its notes use", () => {
  const notes = [
    note("a.md", { priority: 3, done: true, people: ["ann"] }),
    note("b.md", { priority: "high" }),
  ];
  expect(columnValue(notes, "priority", "3")).toBe(3);
  expect(columnValue(notes, "priority", "high")).toBe("high");
  expect(columnValue(notes, "done", "true")).toBe(true);
  expect(columnValue(notes, "people", "ann")).toBe("ann");
  expect(columnValue(notes, "priority", "")).toBe("");
});

it("follows a renamed property in saved views", () => {
  const base = { id: "a", name: "A", query: "" };
  const rename = (view: object) =>
    renameSearchProperty({ ...base, ...view }, "status", "state");
  expect(
    rename({
      view: "table",
      groupBy: "status",
      sortBy: "status",
      columns: ["state", "status", "date"],
      filters: [
        { property: "status", test: "is", value: "status" },
        { property: "folder", test: "is", value: "status" },
      ],
    }),
  ).toMatchObject({
    groupBy: "state",
    sortBy: "state",
    columns: ["state", "date"],
    filters: [
      { property: "state", value: "status" },
      { property: "folder", value: "status" },
    ],
  });
  // Views without a choice of their own show status.
  expect(rename({ view: "board" })).toMatchObject({ groupBy: "state" });
  expect(rename({ view: "table" }).columns?.[0]).toBe("state");
  const other = { ...base, view: "table" as const, columns: ["date"] };
  expect(renameSearchProperty(other, "status", "state")).toBe(other);
});

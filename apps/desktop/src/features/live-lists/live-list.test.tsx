import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { liveListOf, parseLiveList } from "../../../shared/live-list";
import { parseNoteQuery } from "../../../shared/note-query";
import { LiveListView } from "./live-list";

const mocks = vi.hoisted(() => ({
  records: vi.fn(),
  todos: vi.fn(),
  change: vi.fn(),
}));
vi.mock("@/lib/copper", () => ({
  copper: {
    search: { records: mocks.records, indexFile: async () => undefined },
    noteTodos: { list: mocks.todos, change: mocks.change },
  },
}));

const note = (path: string, title: string) => ({
  path,
  title,
  snippet: "",
  tags: [],
  mtimeNs: 1,
  properties: { status: "draft" },
});
const onOpen = vi.fn();
const show = (source: string) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <LiveListView vaultId="v" path="Me.md" source={source} onOpen={onOpen} />
    </QueryClientProvider>,
  );
beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  onOpen.mockReset();
  mocks.records.mockResolvedValue([
    note("Me.md", "Me"),
    note("A.md", "Alpha"),
    note("B.md", "Beta"),
  ]);
});

describe("live lists", () => {
  it("lists matching notes without the note that has the list", async () => {
    show("links-to:this\nlimit: 1");
    await userEvent.click(await screen.findByRole("button", { name: "Alpha" }));
    expect(mocks.records).toHaveBeenCalledWith("v", "links-to:this", "Me.md");
    expect(onOpen).toHaveBeenCalledWith("A.md");
    expect(screen.queryByText("Me")).toBeNull();
    expect(screen.getByRole("button", { name: "Show all 2" })).toBeVisible();
  });

  it("checks a to-do in its note", async () => {
    const todo = {
      path: "A.md",
      title: "Alpha",
      line: 3,
      raw: "- [ ] Call",
      text: "Call",
      done: false,
      due: null,
      priority: null,
    };
    mocks.todos.mockResolvedValue([
      { ...todo, path: "Other.md", text: "Elsewhere" },
      todo,
      { ...todo, line: 4, text: "Finished", done: true },
    ]);
    mocks.change.mockResolvedValue([
      "- [x] Call",
      { path: "A.md", hash: "h", size: 1, mtimeNs: 1 },
    ]);
    show("tag:work\nshow: todos");
    await userEvent.click(
      await screen.findByRole("checkbox", { name: "Call" }),
    );
    await waitFor(() =>
      expect(mocks.change).toHaveBeenCalledWith("v", todo, { done: true }),
    );
    expect(screen.queryByText("Elsewhere")).toBeNull();
    expect(screen.queryByText("Finished")).toBeNull();
  });

  it("shows a table and says what it can't read", async () => {
    show("tag:work before:soon\nshow: table\ncolumns: status\nlimit: many");
    expect(
      await screen.findByRole("button", { name: "Status" }),
    ).toBeDisabled();
    expect(screen.getByText(/limit: many, before:soon/)).toBeVisible();
  });

  it("asks for a search when there is none", () => {
    show("show: list");
    expect(screen.getByText(/Write a search here/)).toBeVisible();
    expect(mocks.records).not.toHaveBeenCalled();
  });
});

it("writes a saved view as a block that reads the same", () => {
  const block = liveListOf({
    query: "garden plan",
    view: "table",
    sortBy: "updated",
    descending: true,
    columns: ["status", "due"],
    filters: [
      { property: "folder", test: "is", value: "My work" },
      { property: "status", test: "is-not", value: "done" },
      { property: "tags", test: "is", value: "home" },
      { property: "due", test: "before", value: "2027-01-01" },
      { property: "owner", test: "empty", value: "" },
      { property: "area", test: "contains", value: "" },
    ],
  });
  expect(block).toBe(
    '```query\ngarden plan folder:"My work" -prop:status=done tag:home prop:due<2027-01-01 -prop:owner sort:-changed\nshow: table\ncolumns: status, due\n```',
  );
  expect(
    parseLiveList(block.split("\n").slice(1, -1).join("\n")),
  ).toMatchObject({ show: "table", columns: ["status", "due"], problems: [] });
});

it("keeps a view sorted by a property with a space in its name", () => {
  for (const descending of [true, false]) {
    const [, query = ""] = liveListOf({
      query: "plan",
      sortBy: "Due date",
      descending,
    }).split("\n");
    expect(parseNoteQuery(query)).toMatchObject({
      groups: [[{ value: "plan" }]],
      sort: { field: "Due date", descending },
    });
  }
});

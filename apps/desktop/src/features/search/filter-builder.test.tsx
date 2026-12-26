import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { expect, it, vi } from "vitest";
import { FilterBuilder } from "./filter-builder";
import { matchingBlocks } from "./search-page";

vi.mock("@/features/file-tree/queries", () => ({
  useVaultTree: () => ({ data: undefined }),
}));
vi.mock("@/features/note-views/queries", () => ({ usePropertyUses: () => [] }));
vi.mock("@/features/search/queries", () => ({
  useNoteList: () => ({ data: [] }),
  usePassages: () => ({}),
}));
vi.mock("@/features/tags/queries", () => ({
  useTags: () => ({ data: [{ tag: "work", count: 2 }] }),
}));

function Harness({ start = "" }) {
  const [query, setQuery] = useState(start);
  return (
    <>
      <output data-testid="query">{query}</output>
      <input
        aria-label="field"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      <FilterBuilder query={query} onQuery={setQuery} matches={3} />
    </>
  );
}
const query = () => screen.getByTestId("query").textContent;

it("writes conditions as a query and leaves out unfinished ones", async () => {
  const user = userEvent.setup();
  render(<Harness start="river" />);
  await user.click(screen.getByRole("button", { name: "Add condition" }));
  expect(query()).toBe("river");
  await user.type(screen.getByRole("combobox", { name: "Tag" }), "work");
  expect(query()).toBe("river tag:work");
  await user.selectOptions(
    screen.getAllByRole("combobox", { name: "Include or leave out" })[1],
    "Without",
  );
  await user.selectOptions(
    screen.getByRole("combobox", { name: "Order" }),
    "Newest change",
  );
  expect(query()).toBe("river -tag:work sort:-changed");
  await user.click(screen.getByRole("button", { name: "Remove condition 1" }));
  expect(query()).toBe("-tag:work sort:-changed");
  expect(screen.getByText("3 matches")).toBeVisible();
});

it("follows what is typed in the field, also either-or parts", async () => {
  const user = userEvent.setup();
  render(<Harness />);
  await user.type(screen.getByLabelText("field"), "has:todo a OR b");
  expect(screen.getByRole("combobox", { name: "What it has" })).toHaveValue(
    "todo",
  );
  expect(screen.getByText("a or b")).toBeVisible();
});

it("shows whole paragraphs around the matches, once each", () => {
  const source = "# T\n\nOne line\nand its end.\n\n- item\n- other item\n";
  const at = (line: number) => ({
    line,
    text: "",
    from: 0,
    to: 0,
    match: "",
    column: 0,
  });
  expect(matchingBlocks(source, [at(4), at(3), at(7)])).toEqual([
    { line: 3, heading: undefined, text: "One line\nand its end." },
    { line: 7, heading: undefined, text: "- other item" },
  ]);
});

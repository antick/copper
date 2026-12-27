import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { expect, it, vi } from "vitest";
import { NoteViewPane } from "@/features/note-views/note-view-pane";
import { type NoteRecord, propertyUses } from "@/lib/copper/note-views";
import type { SavedSearch } from "@/lib/copper/saved-searches";

const mocks = vi.hoisted(() => ({ notes: [] as NoteRecord[] }));
vi.mock("@/features/note-views/queries", () => ({
  usePropertyUses: () => propertyUses(mocks.notes),
}));
const contact = (title: string, name: string): NoteRecord => ({
  path: `${title}.md`,
  title,
  snippet: "",
  tags: [],
  mtimeNs: 0,
  properties: { name },
});
mocks.notes = [
  contact("Contact 1", "Ada Lovelace"),
  contact("Contact 2", "Alan Turing"),
];

function setup(view: Partial<SavedSearch>) {
  const onMove = vi.fn();
  function View() {
    const [search, setSearch] = useState<SavedSearch>({
      id: "s",
      name: "Contacts",
      query: "",
      ...view,
    });
    return (
      <NoteViewPane
        search={search}
        notes={mocks.notes}
        onChange={(next) =>
          setSearch({ id: "s", name: "Contacts", query: "", ...next })
        }
        onOpen={() => {}}
        onPin={() => {}}
        onNewNote={() => {}}
        onMoveNote={onMove}
      />
    );
  }
  render(
    <QueryClientProvider client={new QueryClient()}>
      <View />
    </QueryClientProvider>,
  );
  return { user: userEvent.setup(), onMove };
}

it("shows a property called name beside the title", async () => {
  const { user } = setup({ view: "table", columns: [] });
  await user.click(screen.getByRole("button", { name: "Columns" }));
  await user.click(screen.getByRole("menuitemcheckbox", { name: "Name" }));
  await user.keyboard("{Escape}");
  expect(
    screen.getAllByRole("columnheader").map((cell) => cell.textContent),
  ).toEqual(["Title", "Name"]);
  expect(screen.getByRole("row", { name: /^Contact 1/ })).toHaveTextContent(
    "Contact 1Ada Lovelace",
  );
});

it("groups a board by a property called name and changes it", async () => {
  const { user, onMove } = setup({ view: "board", groupBy: "name" });
  expect(screen.getByRole("region", { name: "Ada Lovelace" })).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Move Contact 1" }));
  await user.click(
    await screen.findByRole("menuitem", { name: "Alan Turing" }),
  );
  expect(onMove).toHaveBeenCalledWith("Contact 1.md", "name", "Alan Turing");
});

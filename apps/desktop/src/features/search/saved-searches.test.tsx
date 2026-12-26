import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { VaultSearchDialog } from "@/components/ui/vault-search-dialog";
import { SavedSearchNavList } from "@/features/search/saved-search-nav-list";
import { useSavedSearches } from "@/features/search/use-saved-searches";
import type { SavedSearch } from "@/lib/copper/saved-searches";
import { SEARCH_LIMIT } from "../../../shared/search-limit";

const VAULT = "a".repeat(64);
const copperMock = vi.hoisted(() => ({
  files: {
    tree: vi.fn(async () => ({ name: "", path: "", kind: "directory" })),
  },
  search: {
    notes: vi.fn(async () => []),
    query: vi.fn(
      async (_vault: string, query: string): Promise<unknown[]> =>
        query === "idea"
          ? [
              { path: "a.md", title: "A", snippet: "", tags: [], mtimeNs: 1 },
              { path: "b.md", title: "B", snippet: "", tags: [], mtimeNs: 2 },
            ]
          : query === "many"
            ? Array.from({ length: SEARCH_LIMIT }, (_, n) => ({
                path: `${n}.md`,
                title: "",
                snippet: "",
                tags: [],
                mtimeNs: n,
              }))
            : [],
    ),
  },
}));
vi.mock("@/lib/copper", () => ({ copper: copperMock }));

function Harness({
  onOpen,
  onDeleted,
}: {
  onOpen: (search: SavedSearch) => void;
  onDeleted: (id: string) => void;
}) {
  const model = useSavedSearches({ onOpen, onDeleted });
  const [searchOpen, setSearchOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setSearchOpen(true)}>
        Search
      </button>
      <SavedSearchNavList
        label="Pinned saved searches"
        searches={model.pinnedSearches}
        vaultId={VAULT}
        pinnedIds={model.pinnedIds}
        onOpen={onOpen}
        onAction={model.act}
        onPinnedChange={model.setPinned}
        onReorder={model.reorderPinned}
      />
      <SavedSearchNavList
        label="Saved searches"
        searches={model.searches}
        vaultId={VAULT}
        pinnedIds={model.pinnedIds}
        onOpen={onOpen}
        onAction={model.act}
        onPinnedChange={model.setPinned}
        onReorder={model.reorder}
      />
      <VaultSearchDialog
        open={searchOpen}
        onOpenChange={setSearchOpen}
        vaultId={VAULT}
        onOpen={() => undefined}
        onPin={() => undefined}
        onSaveSearch={(query) => {
          setSearchOpen(false);
          model.save(query);
        }}
      />
      {model.nameDialog}
    </>
  );
}

function setup() {
  const onOpen = vi.fn();
  const onDeleted = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TooltipProvider>
        <Harness onOpen={onOpen} onDeleted={onDeleted} />
      </TooltipProvider>
    </QueryClientProvider>,
  );
  return { onOpen, onDeleted, user: userEvent.setup() };
}

const list = (name: string) => screen.getByRole("list", { name });

describe("saved searches", () => {
  it("saves a Vault search as a named list with its result count", async () => {
    const { onOpen, user } = setup();
    await user.click(screen.getByRole("button", { name: "Search" }));
    expect(
      screen.queryByRole("button", { name: "Save as list" }),
    ).not.toBeInTheDocument();
    await user.type(
      screen.getByRole("textbox", { name: "Search Vault" }),
      "idea",
    );
    await user.click(screen.getByRole("button", { name: "Save as list" }));
    const name = await screen.findByRole("textbox", { name: "List name" });
    expect(name).toHaveValue("idea");
    await user.clear(name);
    await user.type(name, "Ideas");
    await user.click(screen.getByRole("button", { name: "Save list" }));

    const row = await within(list("Saved searches")).findByRole("button", {
      name: /Ideas/,
    });
    await waitFor(() => expect(row).toHaveTextContent("Ideas2"));
    expect(onOpen).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Ideas", query: "idea" }),
    );
  });

  it("pins, renames and deletes a list without touching notes", async () => {
    const { onDeleted, user } = setup();
    await user.click(screen.getByRole("button", { name: "Search" }));
    await user.type(
      screen.getByRole("textbox", { name: "Search Vault" }),
      "idea",
    );
    await user.click(screen.getByRole("button", { name: "Save as list" }));
    await user.click(await screen.findByRole("button", { name: "Save list" }));
    const row = () =>
      within(list("Saved searches")).getByRole("button", { name: /idea/ });

    await user.pointer({ keys: "[MouseRight]", target: row() });
    await user.click(await screen.findByRole("menuitem", { name: "Pin" }));
    expect(
      within(list("Pinned saved searches")).getByRole("button", {
        name: /idea/,
      }),
    ).toBeInTheDocument();

    await user.pointer({ keys: "[MouseRight]", target: row() });
    await user.click(await screen.findByRole("menuitem", { name: "Rename" }));
    const name = await screen.findByRole("textbox", { name: "List name" });
    await user.clear(name);
    await user.type(name, "Renamed");
    await user.click(screen.getByRole("button", { name: "Rename" }));
    await waitFor(() =>
      expect(
        within(list("Saved searches")).getByRole("button", { name: /Renamed/ }),
      ).toBeInTheDocument(),
    );

    await user.pointer({
      keys: "[MouseRight]",
      target: within(list("Saved searches")).getByRole("button", {
        name: /Renamed/,
      }),
    });
    await user.click(
      await screen.findByRole("menuitem", { name: "Delete list" }),
    );
    expect(
      within(list("Saved searches")).queryAllByRole("button"),
    ).toHaveLength(0);
    expect(
      within(list("Pinned saved searches")).queryAllByRole("button"),
    ).toHaveLength(0);
    expect(onDeleted).toHaveBeenCalledTimes(1);
  });
});

it("says when a saved search has more matches than it can count", async () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SavedSearchNavList
        label="Saved searches"
        searches={[{ id: "s", name: "Many", query: "many" }]}
        vaultId={VAULT}
        pinnedIds={[]}
        onOpen={vi.fn()}
        onAction={vi.fn()}
        onPinnedChange={vi.fn()}
        onReorder={vi.fn()}
      />
    </QueryClientProvider>,
  );
  expect(await screen.findByText(`${SEARCH_LIMIT}+`)).toBeInTheDocument();
});

it("renames a property in views and gives back those that did not change", () => {
  const { result } = renderHook(() =>
    useSavedSearches({ onOpen: vi.fn(), onDeleted: vi.fn() }),
  );
  const view = (id: string, groupBy: string): SavedSearch => ({
    id,
    name: id,
    query: "",
    view: "board",
    groupBy,
  });
  const groups = () => result.current.searches.map(({ groupBy }) => groupBy);
  act(() =>
    result.current.restore(
      [view("a", "status"), view("b", "status"), view("c", "type")],
      [],
    ),
  );
  let renamed = { count: 0, undo: () => {} };
  act(() => {
    renamed = result.current.renameProperty("status", "state");
  });
  expect(renamed.count).toBe(2);
  expect(groups()).toEqual(["state", "state", "type"]);
  act(() => result.current.changeView("b", { view: "table", groupBy: "date" }));
  act(() => renamed.undo());
  expect(groups()).toEqual(["status", "date", "type"]);
});

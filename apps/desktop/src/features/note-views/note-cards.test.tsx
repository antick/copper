import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cardColumns, NoteCards } from "@/features/note-views/note-cards";
import { type NoteRecord, normalizeNoteView } from "@/lib/copper/note-views";

vi.mock("@/lib/copper", () => ({
  copper: { files: { locks: async () => ["Note 2.md"] } },
}));
vi.mock("@/features/editor/use-vault-image", () => ({
  useVaultImage: () => ({ url: "blob:x", failed: false }),
}));

const note = (at: number, more: Partial<NoteRecord> = {}): NoteRecord => ({
  path: `Note ${at}.md`,
  title: `Note ${at}`,
  snippet: `# Note ${at}\nSome **words** about ${at}`,
  tags: [],
  mtimeNs: 0,
  properties: {},
  ...more,
});
const WIDTH = 720;
beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(WIDTH);
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(WIDTH);
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(600);
});
afterEach(() => vi.restoreAllMocks());

function show(notes: NoteRecord[]) {
  const actions = { onOpen: vi.fn(), onPin: vi.fn(), onNewNote: vi.fn() };
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NoteCards
        vaultId="v"
        notes={notes}
        {...actions}
        fileActions={{
          vaultId: "v",
          onRename: vi.fn(),
          onArchive: vi.fn(),
          onRestore: vi.fn(),
          onTrash: vi.fn(),
        }}
      />
    </QueryClientProvider>,
  );
  return { user: userEvent.setup(), ...actions };
}
const card = (at: number) =>
  screen.getByRole("button", { name: new RegExp(`^Note ${at}\\b`) });

it("fits as many cards beside each other as there is room for", () => {
  expect([200, 480, 720, 1200].map(cardColumns)).toEqual([1, 2, 3, 5]);
});

it("shows the picture, start of the text, tags and the lock", async () => {
  show([
    note(1, { image: "a.png", tags: ["one", "two", "three", "four"] }),
    note(2),
  ]);
  expect(card(1).querySelector(".copper-note-thumbnail")).not.toBeNull();
  expect(card(1)).toHaveTextContent("Some words about 1");
  expect(card(1)).toHaveTextContent("+1");
  // No empty place where a picture could be.
  expect(card(2).querySelector(".copper-note-thumbnail")).toBeNull();
  await waitFor(() => expect(card(2)).toHaveAccessibleName(/Locked/));
  expect(card(1)).not.toHaveAccessibleName(/Locked/);
});

it("moves with the arrow keys and is one stop for Tab", async () => {
  const { user, onOpen } = show([1, 2, 3, 4, 5].map((at) => note(at)));
  await user.tab();
  expect(card(1)).toHaveFocus();
  await user.keyboard("{ArrowRight}");
  expect(card(2)).toHaveFocus();
  await user.keyboard("{ArrowDown}");
  expect(card(5)).toHaveFocus();
  await user.keyboard("{ArrowUp}{ArrowUp}{ArrowRight}{ArrowDown}");
  // The last row is short, so the step goes to its last card.
  expect(card(5)).toHaveFocus();
  await user.keyboard("{Home}{ArrowLeft}");
  expect(card(1)).toHaveFocus();
  await user.keyboard("{End}{Enter}");
  expect(onOpen).toHaveBeenCalledWith("Note 5.md");
  await user.tab();
  expect(screen.getByRole("button", { name: "New note" })).toHaveFocus();
});

it("has the menu of a note", async () => {
  const { user } = show([note(1)]);
  await user.pointer({ keys: "[MouseRight]", target: card(1) });
  expect(
    within(await screen.findByRole("menu")).getByRole("menuitem", {
      name: "Lock",
    }),
  ).toBeVisible();
});

it("draws only the cards in sight and still says how many there are", () => {
  show(Array.from({ length: 5000 }, (_, at) => note(at + 1)));
  const cards = screen.getAllByRole("listitem");
  expect(cards.length).toBeLessThan(60);
  expect(cards[0]).toHaveAttribute("aria-setsize", "5000");
});

it("keeps cards as the way a saved search is shown", () => {
  expect(normalizeNoteView({ view: "cards" })).toEqual({ view: "cards" });
  expect(normalizeNoteView({ view: "tiles" })).toEqual({});
});

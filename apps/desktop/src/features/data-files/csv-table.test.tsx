import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { DataFilePane } from "@/features/data-files/data-file-pane";

const disk = vi.hoisted(() => ({ text: "", saved: [] as string[] }));
vi.mock("@tanstack/react-virtual", () => ({
  useVirtualizer: ({ count }: { count: number }) => ({
    getVirtualItems: () =>
      Array.from({ length: count }, (_, index) => ({
        index,
        start: index * 30,
        end: index * 30 + 30,
      })),
    getTotalSize: () => count * 30,
    scrollToIndex: () => undefined,
  }),
}));
vi.mock("@/lib/copper", () => ({
  copper: {
    files: {
      read: async () => [disk.text, { hash: disk.text }],
      save: async (_vault: string, _path: string, contents: string) => {
        disk.text = contents;
        disk.saved.push(contents);
        return { hash: contents };
      },
    },
  },
}));

function show(path = "people.csv") {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <DataFilePane vaultId="v" path={path} editor={<p>The text</p>} />
    </QueryClientProvider>,
  );
}
const column = () =>
  screen
    .getAllByRole("row")
    .slice(1)
    .map((row) => row.querySelector("td")?.textContent);

beforeEach(() => {
  localStorage.clear();
  disk.saved = [];
  disk.text = 'Name,Age\nMina,9\n"Sam",10\nAda,\n';
});

it("edits a cell from the keyboard and changes nothing else in the file", async () => {
  const user = userEvent.setup();
  const { unmount } = show();
  const cell = await screen.findByRole("button", { name: "9" });
  await user.click(cell);
  await user.keyboard("{Enter}");
  const input = screen.getByRole("textbox", { name: "Cell" });
  expect(input).toHaveValue("9");
  await user.clear(input);
  await user.type(input, "11{Enter}");
  await user.keyboard("{Control>}z{/Control}");
  expect(screen.getByRole("button", { name: "9" })).toBeVisible();
  await user.keyboard("{Control>}{Shift>}z{/Shift}{/Control}");
  unmount();
  await waitFor(() =>
    expect(disk.saved.at(-1)).toBe('Name,Age\nMina,11\n"Sam",10\nAda,\n'),
  );
});

it("sorts and filters what is on screen without touching the file", async () => {
  const user = userEvent.setup();
  const { unmount } = show();
  await screen.findByText("3 rows");
  await user.click(screen.getByRole("button", { name: "Column Age" }));
  await user.click(await screen.findByRole("menuitem", { name: "Sort down" }));
  expect(column()).toEqual(["Sam", "Mina", "Ada"]);
  fireEvent.change(screen.getByRole("searchbox", { name: "Filter rows" }), {
    target: { value: "mi" },
  });
  expect(screen.getByText("1 of 3 rows")).toBeVisible();
  expect(column()).toEqual(["Mina"]);
  unmount();
  expect(disk.saved).toEqual([]);
});

it("splits at another sign on request, and keeps the file as it is", async () => {
  const user = userEvent.setup();
  disk.text = "Name;Note\nMina;a,b\n";
  const { unmount } = show();
  expect(await screen.findByRole("button", { name: "a,b" })).toBeVisible();
  const pick = () => screen.getByRole("combobox", { name: "Separator" });
  expect(pick()).toHaveValue(";");
  await user.selectOptions(pick(), "Comma");
  expect(screen.getByRole("button", { name: "Mina;a" })).toBeVisible();
  unmount();
  show();
  expect(await screen.findByRole("button", { name: "Mina;a" })).toBeVisible();
  expect(disk.saved).toEqual([]);
});

it("remembers whether a kind of file shows as text", async () => {
  const user = userEvent.setup();
  const { unmount } = show();
  await user.click(screen.getByRole("button", { name: "Text" }));
  expect(screen.getByText("The text")).toBeVisible();
  unmount();
  show("other.csv");
  expect(screen.getByText("The text")).toBeVisible();
});

it("shows a tree, and says why a broken file has none", async () => {
  const user = userEvent.setup();
  disk.text = '{"list":[{"name":"Tea"}]}';
  const { unmount } = show("a.json");
  await user.click(screen.getByRole("button", { name: "Tree" }));
  await user.type(
    await screen.findByRole("searchbox", { name: "Find in this file" }),
    "tea",
  );
  expect(screen.getByText("Tea")).toBeVisible();
  unmount();
  disk.text = "{";
  show("a.json");
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "can’t be shown as a tree",
  );
});

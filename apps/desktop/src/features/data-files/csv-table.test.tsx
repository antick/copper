import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { DataFilePane } from "@/features/data-files/data-file-pane";
import { lockKey } from "@/features/locks/locks";

const disk = vi.hoisted(() => ({
  text: "",
  saved: [] as string[],
  locks: [] as string[],
  encoding: undefined as string | undefined,
}));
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
      locks: async () => disk.locks,
      read: async (_vault: string, _path: string, encoding?: string) => [
        disk.text,
        {
          hash: disk.text,
          ...(disk.encoding ? { encoding: encoding ?? disk.encoding } : {}),
        },
      ],
      convertToUtf8: async () => {
        disk.encoding = undefined;
        return { hash: "utf8" };
      },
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
  disk.locks = [];
  disk.encoding = undefined;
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

it("reaches a cell with Tab when the filter hides the current one", async () => {
  const user = userEvent.setup();
  show();
  await user.click(await screen.findByRole("button", { name: "9" }));
  const stops = () =>
    [...document.querySelectorAll<HTMLElement>("[data-cell]")]
      .filter(({ tabIndex }) => tabIndex === 0)
      .map(({ textContent }) => textContent);
  expect(stops()).toEqual(["9"]);
  const filter = screen.getByRole("searchbox", { name: "Filter rows" });
  await user.type(filter, "sam");
  expect(stops()).toEqual(["10"]);
  act(() => screen.getByRole("button", { name: "10" }).focus());
  await user.keyboard("{ArrowLeft}");
  expect(screen.getByRole("button", { name: "Sam" })).toHaveFocus();
  // The names of the columns are there even without rows.
  await user.type(filter, " nobody");
  expect(stops()).toEqual(["Name"]);
});

it("reaches a cell with Tab after the current column is gone", async () => {
  const user = userEvent.setup();
  show();
  await user.click(await screen.findByRole("button", { name: "9" }));
  await user.click(screen.getByRole("button", { name: "Column Age" }));
  await user.click(
    await screen.findByRole("menuitem", { name: "Delete column" }),
  );
  const [stop, ...others] = [
    ...document.querySelectorAll<HTMLElement>("[data-cell]"),
  ].filter(({ tabIndex }) => tabIndex === 0);
  expect(others).toEqual([]);
  expect(stop).toHaveTextContent("Mina");
  act(() => stop.focus());
  await user.keyboard("{ArrowDown}");
  expect(screen.getByRole("button", { name: "Sam" })).toHaveFocus();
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

it("shows a file that is not UTF-8, and edits it only after the conversion", async () => {
  const user = userEvent.setup();
  disk.encoding = "windows-1252";
  const { unmount } = show();
  await user.dblClick(await screen.findByRole("button", { name: "9" }));
  expect(screen.queryByRole("textbox", { name: "Cell" })).toBeNull();
  expect(screen.getByRole("button", { name: "Row" })).toBeDisabled();
  await user.selectOptions(
    screen.getByRole("combobox", { name: "Text encoding" }),
    "windows-1251",
  );
  await user.click(screen.getByRole("button", { name: "Convert to UTF-8" }));
  await waitFor(() =>
    expect(screen.queryByText(/not UTF-8/)).not.toBeInTheDocument(),
  );
  await user.dblClick(screen.getByRole("button", { name: "9" }));
  await user.type(screen.getByRole("textbox", { name: "Cell" }), "0{Enter}");
  unmount();
  await waitFor(() => expect(disk.saved.at(-1)).toContain("Mina,90"));
});

it("sums up a column from its menu, for all rows and with the keyboard", async () => {
  const user = userEvent.setup();
  show();
  await user.type(
    await screen.findByRole("searchbox", { name: "Filter rows" }),
    "mina",
  );
  screen.getByRole("button", { name: "Column Age" }).focus();
  await user.keyboard("{Enter}");
  await user.click(await screen.findByRole("menuitem", { name: "Summary" }));
  const card = await screen.findByRole("region", { name: "Summary of Age" });
  await waitFor(() => expect(card).toHaveFocus());
  expect(card).toHaveTextContent(
    "AgeNumberValues2Empty1Different2Smallest9Largest10Average9.5Total19All 3 rows of the file.",
  );
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("region", { name: "Summary of Age" })).toBeNull();
  expect(screen.getByRole("button", { name: "Age" })).toHaveFocus();
});

it("removes repeated rows only after a preview, and undoes it in one step", async () => {
  const user = userEvent.setup();
  const before = 'Name,Age\nMina,9\n"Sam",10\nMina,"9"\nMina,8\n';
  disk.text = before;
  const { unmount } = show();
  const start = async () => {
    await user.click(await screen.findByRole("button", { name: "Clean up" }));
    await user.click(
      await screen.findByRole("menuitem", { name: "Remove repeated rows…" }),
    );
    return screen.findByRole("region", { name: "Remove repeated rows" });
  };
  let bar = await start();
  expect(bar).toHaveTextContent(
    "1 row repeats an earlier one. The first of each stays.",
  );
  expect(
    screen.getByRole("button", { name: "Row 3, repeats an earlier row" }),
  ).toBeDisabled();
  expect(column()).toEqual(["Mina", "Sam", "Mina", "Mina"]);
  await user.click(screen.getByRole("button", { name: "Cancel" }));
  expect(disk.saved).toEqual([]);

  bar = await start();
  await user.click(screen.getByRole("checkbox", { name: "All columns" }));
  expect(bar).toHaveTextContent("2 rows repeat earlier ones.");
  await user.click(
    screen.getByRole("checkbox", { name: "Show only marked rows" }),
  );
  expect(column()).toEqual(["Mina", "Mina"]);
  await user.click(screen.getByRole("button", { name: "Remove 2 rows" }));
  expect(column()).toEqual(["Mina", "Sam"]);
  await waitFor(() =>
    expect(disk.saved.at(-1)).toBe('Name,Age\nMina,9\n"Sam",10\n'),
  );
  await user.keyboard("{Control>}z{/Control}");
  expect(column()).toEqual(["Mina", "Sam", "Mina", "Mina"]);
  unmount();
  await waitFor(() => expect(disk.saved.at(-1)).toBe(before));
});

it("trims all rows, and says so when the filter hides some", async () => {
  const user = userEvent.setup();
  disk.text = "Name,Age\n Mina ,9\nSam, 10\n";
  show();
  await user.type(
    await screen.findByRole("searchbox", { name: "Filter rows" }),
    "sam",
  );
  await user.click(screen.getByRole("button", { name: "Clean up" }));
  await user.click(
    await screen.findByRole("menuitem", { name: "Trim spaces…" }),
  );
  expect(
    await screen.findByText(
      "2 cells have spaces around the text. This changes all rows, also the ones that the filter hides.",
    ),
  ).toBeVisible();
  expect(
    screen.getByRole("button", { name: "10" }),
  ).toHaveAccessibleDescription("Has spaces around its text");
  await user.click(screen.getByRole("button", { name: "Trim 2 cells" }));
  await waitFor(() =>
    expect(disk.saved.at(-1)).toBe("Name,Age\nMina,9\nSam,10\n"),
  );
});

it("shows the new columns of a split before it adds them", async () => {
  const user = userEvent.setup();
  disk.text = "Name,Place\nMina,Rome / Italy\nSam,Oslo\n";
  show();
  await user.click(await screen.findByRole("button", { name: "Sam" }));
  await user.click(screen.getByRole("button", { name: "Clean up" }));
  await user.click(
    await screen.findByRole("menuitem", { name: "Split a column…" }),
  );
  const bar = await screen.findByRole("region", { name: "Split a column" });
  expect(bar).toHaveFocus();
  expect(bar).toHaveTextContent("No cell of “Name” has this sign.");
  expect(screen.getByRole("button", { name: "Apply" })).toBeDisabled();
  await user.selectOptions(
    screen.getByRole("combobox", { name: "Column" }),
    "Place",
  );
  await user.selectOptions(
    screen.getByRole("combobox", { name: "at" }),
    "Other text",
  );
  await user.type(
    screen.getByRole("textbox", { name: "Text to split at" }),
    "/",
  );
  expect(screen.getByRole("button", { name: "Place 2" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Italy" })).toBeVisible();
  expect(disk.saved).toEqual([]);
  await user.click(screen.getByRole("button", { name: "Add 2 columns" }));
  await waitFor(() =>
    expect(disk.saved.at(-1)).toBe(
      "Name,Place,Place 1,Place 2\nMina,Rome / Italy,Rome,Italy\nSam,Oslo,Oslo,\n",
    ),
  );
  await user.keyboard("{Control>}z{/Control}");
  expect(screen.queryByRole("button", { name: "Place 2" })).toBeNull();
  await waitFor(() =>
    expect(disk.saved.at(-1)).toBe("Name,Place\nMina,Rome / Italy\nSam,Oslo\n"),
  );
});

it("applies nothing when the file gets locked during a preview", async () => {
  const user = userEvent.setup();
  disk.text = "Name\n Mina \n";
  const client = new QueryClient();
  render(
    <QueryClientProvider client={client}>
      <DataFilePane vaultId="v" path="people.csv" editor={<p>The text</p>} />
    </QueryClientProvider>,
  );
  await user.click(await screen.findByRole("button", { name: "Clean up" }));
  await user.click(
    await screen.findByRole("menuitem", { name: "Trim spaces…" }),
  );
  const apply = await screen.findByRole("button", { name: "Trim 1 cell" });
  expect(apply).toBeEnabled();
  act(() => client.setQueryData(lockKey("v"), ["people.csv"]));
  await waitFor(() => expect(apply).toBeDisabled());
  await user.click(screen.getByRole("button", { name: "Cancel" }));
  expect(disk.saved).toEqual([]);
});

it("can be read and summed up, but not changed, while it is locked", async () => {
  const user = userEvent.setup();
  disk.locks = ["people.csv"];
  const { unmount } = show();
  expect(await screen.findByText("This file is locked.")).toBeVisible();
  await user.dblClick(screen.getByRole("button", { name: "9" }));
  await user.keyboard("5{Delete}{Control>}z{/Control}");
  expect(screen.queryByRole("textbox", { name: "Cell" })).toBeNull();
  expect(screen.getByRole("button", { name: "Clean up" })).toBeDisabled();
  await user.click(screen.getByRole("button", { name: "Column Age" }));
  expect(
    (await screen.findAllByRole("menuitem")).map((item) => item.textContent),
  ).toEqual(["Summary", "Sort up", "Sort down"]);
  unmount();
  expect(disk.saved).toEqual([]);
});

it("closes the summary of a name that is edited", async () => {
  const user = userEvent.setup();
  show();
  const name = await screen.findByRole("button", { name: "Name" });
  const summary = () => screen.queryByRole("region", { name: /Summary/ });
  const header = name.closest("th") as HTMLElement;
  await user.hover(header);
  await waitFor(() => expect(summary()).not.toBeNull(), { timeout: 2000 });
  await user.dblClick(name);
  await user.type(screen.getByRole("textbox", { name: "Cell" }), "s");
  await user.unhover(header);
  expect(summary()).toBeNull();
  await user.keyboard("{Enter}");
  expect(summary()).toBeNull();
});

it("keeps the order of the rows in the preview of a split", async () => {
  const user = userEvent.setup();
  disk.text = 'Who,Age\n"Z, A",1\n"B, C",2\n"M, B",3\n';
  show();
  const sorted = (name: string) =>
    screen
      .getByRole("button", { name })
      .closest("th")
      ?.getAttribute("aria-sort");
  await user.click(await screen.findByRole("button", { name: "Column Age" }));
  await user.click(await screen.findByRole("menuitem", { name: "Sort down" }));
  expect(column()).toEqual(["M, B", "B, C", "Z, A"]);
  await user.click(screen.getByRole("button", { name: "Who" }));
  await user.click(screen.getByRole("button", { name: "Clean up" }));
  await user.click(
    await screen.findByRole("menuitem", { name: "Split a column…" }),
  );
  await screen.findByRole("region", { name: "Split a column" });
  expect(column()).toEqual(["M, B", "B, C", "Z, A"]);
  expect(sorted("Age")).toBe("descending");
  expect(sorted("Who 1")).toBeNull();
  // A choice in the preview is for the same column after it.
  await user.click(screen.getByRole("button", { name: "Column Who 1" }));
  expect(await screen.findByRole("menu")).not.toHaveTextContent("Sort up");
  await user.keyboard("{Escape}");
  await user.click(screen.getByRole("button", { name: "Column Age" }));
  await user.click(await screen.findByRole("menuitem", { name: "Sort up" }));
  expect(column()).toEqual(["Z, A", "B, C", "M, B"]);
  await user.click(screen.getByRole("button", { name: "Cancel" }));
  expect(column()).toEqual(["Z, A", "B, C", "M, B"]);
  expect(sorted("Age")).toBe("ascending");
});

it("keeps the focus and the summary on the right column around a split", async () => {
  const user = userEvent.setup();
  disk.text = "Name,Age\nA-B,1\nC-D,2\n";
  show();
  const split = async () => {
    await user.click(await screen.findByRole("button", { name: "Name" }));
    await user.click(screen.getByRole("button", { name: "Clean up" }));
    await user.click(
      await screen.findByRole("menuitem", { name: "Split a column…" }),
    );
    await user.selectOptions(
      await screen.findByRole("combobox", { name: "at" }),
      "Hyphen",
    );
  };
  await split();
  await user.click(screen.getByRole("button", { name: "2" }));
  await user.click(screen.getByRole("button", { name: "Cancel" }));
  expect(screen.getByRole("button", { name: "Age" })).toHaveFocus();
  // A column that only the preview had stands for the one that was split.
  await split();
  await user.click(screen.getByRole("button", { name: "B" }));
  await user.click(screen.getByRole("button", { name: "Cancel" }));
  expect(screen.getByRole("button", { name: "Name" })).toHaveFocus();

  await split();
  await user.click(screen.getByRole("button", { name: "Add 2 columns" }));
  await user.click(screen.getByRole("button", { name: "Column Name 1" }));
  await user.click(await screen.findByRole("menuitem", { name: "Summary" }));
  expect(
    await screen.findByRole("region", { name: "Summary of Name 1" }),
  ).toBeVisible();
  await user.click(screen.getByRole("button", { name: "A-B" }));
  await user.keyboard("{Control>}z{/Control}");
  expect(screen.queryByRole("button", { name: "Name 1" })).toBeNull();
  expect(screen.queryByRole("region", { name: /Summary/ })).toBeNull();
});

it("shows the summary of a name also in a locked file", async () => {
  disk.locks = ["people.csv"];
  show();
  await screen.findByText("This file is locked.");
  const name = screen.getByRole("button", { name: "Age" });
  await userEvent.hover(name.closest("th") as HTMLElement);
  expect(
    await screen.findByRole(
      "region",
      { name: "Summary of Age" },
      {
        timeout: 2000,
      },
    ),
  ).toBeVisible();
});

it("keeps the focus in the table when the last column is gone", async () => {
  const user = userEvent.setup();
  disk.text = "Name,Age\n Mina ,9\n";
  show();
  await user.click(await screen.findByRole("button", { name: "9" }));
  await user.click(screen.getByRole("button", { name: "Column Age" }));
  await user.click(
    await screen.findByRole("menuitem", { name: "Delete column" }),
  );
  await user.click(screen.getByRole("button", { name: "Clean up" }));
  await user.click(
    await screen.findByRole("menuitem", { name: "Trim spaces…" }),
  );
  await user.click(await screen.findByRole("button", { name: "Cancel" }));
  expect(screen.getByRole("button", { name: "Name" })).toHaveFocus();
});

import fs from "node:fs";
import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { queryClient } from "@/app/query-client";
import { TooltipProvider } from "@/components/ui/tooltip";
import { combinedContents, linkList } from "@/features/combined/combined-notes";
import { CombinedPane } from "@/features/combined/combined-pane";

vi.mock("@/features/editor/copper-editor", () => ({
  CopperEditor: ({ path }: { path: string }) => <p>Editor of {path}</p>,
}));

const vaultId = "a".repeat(64);
const files = new Map<string, string>();
const node = (path: string) => ({
  name: path,
  path,
  kind: "file",
  fileKind: "markdown",
  children: [],
});

beforeEach(() => {
  queryClient.clear();
  files.clear();
  files.set("Start.md", "One two three\n");
  files.set("End.md", "---\ntag: x\n---\nFour five\n");
  files.set("Book.md", combinedContents(["Start.md", "End.md"]));
  window.copperDesktop = {
    on: () => () => undefined,
    invoke: async (command: string, args: Record<string, string>) => {
      const path = args.path ?? "";
      const revision = { path, hash: files.get(path) };
      if (command === "read_file") return [files.get(path), revision];
      if (command === "save_file") {
        files.set(path, args.contents ?? "");
        return { path, hash: args.contents };
      }
      if (command === "create_file") {
        files.set(path, args.contents ?? "");
        return path;
      }
      if (command === "vault_tree")
        return {
          name: "Vault",
          path: "",
          kind: "directory",
          children: [...files.keys()].map(node),
        };
      return [];
    },
  } as unknown as typeof window.copperDesktop;
});

const show = (path = "Book.md") =>
  render(
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <CombinedPane
          vaultId={vaultId}
          path={path}
          focused
          livePreview
          onOpen={vi.fn()}
          editor={<p>Plain editor</p>}
        />
      </TooltipProvider>
    </QueryClientProvider>,
  );

it("shows the listed notes as one page, and the list on request", async () => {
  show();
  expect(await screen.findByText("Editor of Start.md")).toBeVisible();
  expect(screen.getByText("Editor of End.md")).toBeVisible();
  await waitFor(() =>
    expect(screen.getByRole("status")).toHaveTextContent("5 words in 2 notes"),
  );
  fireEvent.click(screen.getByRole("button", { name: "List" }));
  expect(screen.getByText("Plain editor")).toBeVisible();
});

it("blurs the names on the page in private mode", async () => {
  const sheet = document.createElement("style");
  sheet.textContent = fs.readFileSync("src/styles/note-tools.css", "utf8");
  document.head.append(sheet);
  try {
    show();
    const names = await screen.findAllByText("Start");
    expect(names).toHaveLength(2);
    const filters = () => names.map((name) => getComputedStyle(name).filter);
    expect(filters().join()).not.toContain("blur");
    document.documentElement.setAttribute("data-private", "");
    expect(filters()).toEqual(["blur(5px)", "blur(5px)"]);
  } finally {
    document.documentElement.removeAttribute("data-private");
    sheet.remove();
  }
});

it("leaves other notes alone", async () => {
  show("Start.md");
  await screen.findByText("Plain editor");
  expect(screen.queryByRole("button", { name: "One page" })).toBeNull();
});

it("moves, plans and creates notes without renaming a file", async () => {
  show();
  const end = await screen.findByRole("button", { name: /^End/ });
  fireEvent.keyDown(end, { key: "ArrowUp", altKey: true });
  await waitFor(() =>
    expect(files.get("Book.md")).toContain("- [[End]]\n- [[Start]]\n"),
  );
  await waitFor(() =>
    expect(screen.getByRole("button", { name: /^End/ })).toHaveFocus(),
  );
  const add = screen.getByRole("combobox", { name: "Add a note or a plan" });
  fireEvent.change(add, { target: { value: "The storm" } });
  fireEvent.submit(add);
  fireEvent.click(
    await screen.findByRole("button", { name: "Create the note" }),
  );
  await waitFor(() =>
    expect(files.get("Book.md")).toContain("- [[The storm]]\n"),
  );
  expect(await screen.findByText("Editor of The storm.md")).toBeVisible();
  expect([...files.keys()]).toEqual([
    "Start.md",
    "End.md",
    "Book.md",
    "The storm.md",
  ]);
});

it("creates a missing note where its link leads", async () => {
  files.set(
    "Books/One.md",
    "---\ncombined: true\n---\n\n- [[Ideas/Sea: storm]] first\n- [[Calm]]\n",
  );
  show("Books/One.md");
  const create = await screen.findAllByRole("button", {
    name: "Create the note",
  });
  fireEvent.click(create[0] as HTMLElement);
  await waitFor(() =>
    expect(files.get("Books/One.md")).toContain(
      "- [[Ideas/Sea storm|Sea: storm]] first\n",
    ),
  );
  fireEvent.click(
    await screen.findByRole("button", { name: "Create the note" }),
  );
  await waitFor(() => expect(files.has("Books/Calm.md")).toBe(true));
  expect(files.has("Ideas/Sea storm.md")).toBe(true);
  expect(files.get("Books/One.md")).toContain("- [[Calm]]\n");
});

it("keeps notes with the same name apart", () => {
  expect(combinedContents(["A/Plan.md", "B/Plan.md", "Other.md"])).toBe(
    "---\ncombined: true\n---\n\n- [[A/Plan|Plan]]\n- [[B/Plan|Plan]]\n- [[Other]]\n",
  );
});

it("names the folder of a note, as another one can have its name", () => {
  expect(combinedContents(["A/Plan.md"])).toContain("- [[A/Plan|Plan]]\n");
});

it("links a planned note to the new file when the name is there already", async () => {
  files.set("Other/Calm.md", "Another calm\n");
  files.set("Books/One.md", "---\ncombined: true\n---\n\n- Calm\n");
  show("Books/One.md");
  fireEvent.click(
    await screen.findByRole("button", { name: "Create the note" }),
  );
  await waitFor(() =>
    expect(files.get("Books/One.md")).toContain("- [[Books/Calm|Calm]]\n"),
  );
  expect(await screen.findByText("Editor of Books/Calm.md")).toBeVisible();
});

it("links to notes that share a name by their folder", () => {
  expect(linkList(["Work/Plan.md", "Home/Plan.md", "Peas.md"])).toBe(
    "- [[Work/Plan|Plan]]\n- [[Home/Plan|Plan]]\n- [[Peas]]",
  );
});

it("shows notes whose name or folder can't stand in a wiki link", async () => {
  const odd = ["Work/C# basics.md", "Work/[Draft] plan.md", "A|B/One.md"];
  for (const path of [...odd, "Work/Good.md"]) files.set(path, "Text\n");
  const list = combinedContents([...odd, "Work/Good.md"], "Work");
  expect(list).toContain(
    "- [C# basics](C%23%20basics.md)\n- [\\[Draft\\] plan](%5BDraft%5D%20plan.md)\n- [One](../A%7CB/One.md)\n- [[Work/Good|Good]]\n",
  );
  files.set(
    "Work/Book.md",
    `${list}- [Lost](Lost%23.md)\n- [Web](https://a.org/b.md)\n`,
  );
  show("Work/Book.md");
  for (const path of [...odd, "Work/Good.md"])
    expect(await screen.findByText(`Editor of ${path}`)).toBeVisible();
  expect(screen.getByRole("button", { name: /^\[Draft\] plan/ })).toBeVisible();
  const create = screen.getAllByRole("button", { name: "Create the note" });
  expect(create).toHaveLength(2);
  fireEvent.click(create[0] as HTMLElement);
  await waitFor(() =>
    expect(files.get("Work/Book.md")).toContain("- [[Work/Lost|Lost]]\n"),
  );
  expect(files.has("Work/Lost.md")).toBe(true);
});

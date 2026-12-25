import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { PropertiesPanel } from "./properties-panel";

const mocks = vi.hoisted(() => ({
  read: vi.fn(),
  update: vi.fn(),
  flush: vi.fn(),
}));
vi.mock("@/lib/copper", () => ({
  copper: {
    properties: {
      read: (...args: unknown[]) => mocks.read(...args),
      update: (...args: unknown[]) => mocks.update(...args),
    },
    search: {
      indexFile: async () => undefined,
      records: async () => [
        {
          path: "Other.md",
          title: "Other",
          snippet: "",
          tags: [],
          mtimeNs: 1,
          properties: { budget: 3, status: "active" },
        },
      ],
    },
  },
}));
vi.mock("@/lib/copper/events", () => ({
  flushOpenDocuments: () => mocks.flush(),
}));
beforeEach(() => {
  mocks.read.mockReset().mockResolvedValue({
    raw: "status: todo",
    body: "Old cached body",
    values: { status: "todo" },
  });
  mocks.update
    .mockReset()
    .mockResolvedValue([
      "---\nstatus: done\n---\nLatest body",
      { hash: "new", path: "Note.md", size: 1, mtimeNs: 1 },
    ]);
  mocks.flush.mockReset().mockResolvedValue(undefined);
});
function mount() {
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <PropertiesPanel vaultId="v" path="Note.md" />
    </QueryClientProvider>,
  );
}
it("flushes unsaved text before sending a property-only patch", async () => {
  mount();
  const status = await screen.findByDisplayValue("todo");
  fireEvent.change(status, { target: { value: "done" } });
  fireEvent.blur(status);
  await waitFor(() =>
    expect(mocks.update).toHaveBeenCalledWith("v", "Note.md", {
      status: "done",
    }),
  );
  expect(mocks.flush.mock.invocationCallOrder[0]).toBeLessThan(
    mocks.update.mock.invocationCallOrder[0],
  );
});
it("does not patch properties when saving the active document fails", async () => {
  mocks.flush.mockRejectedValue(new Error("Disk full"));
  mount();
  const status = await screen.findByDisplayValue("todo");
  fireEvent.change(status, { target: { value: "done" } });
  fireEvent.blur(status);
  expect(await screen.findByRole("alert")).toHaveTextContent("Disk full");
  expect(mocks.update).not.toHaveBeenCalled();
});
it("adds properties with the shared app dialog and restores focus on cancel", async () => {
  const prompt = vi.spyOn(window, "prompt");
  const user = userEvent.setup();
  mount();
  const trigger = await screen.findByRole("button", { name: "Add property" });
  await user.click(trigger);
  const input = await screen.findByRole("combobox", { name: "Property name" });
  expect(input).toHaveFocus();
  await user.type(input, "author{Enter}");
  await waitFor(() =>
    expect(mocks.update).toHaveBeenCalledWith("v", "Note.md", { author: "" }),
  );
  expect(prompt).not.toHaveBeenCalled();
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await user.click(trigger);
  await screen.findByRole("combobox", { name: "Property name" });
  await user.keyboard("{Escape}");
  await waitFor(() => expect(trigger).toHaveFocus());
  prompt.mockRestore();
});
it("keeps duplicate property errors in the dialog without changing the note", async () => {
  const user = userEvent.setup();
  mount();
  await user.click(await screen.findByRole("button", { name: "Add property" }));
  await user.type(
    await screen.findByRole("combobox", { name: "Property name" }),
    "status{Enter}",
  );
  expect(await screen.findByRole("alert")).toHaveTextContent("already exists");
  expect(mocks.update).not.toHaveBeenCalled();
  expect(screen.getByRole("dialog")).toBeVisible();
});

it("shows the line and reason when the frontmatter is invalid", async () => {
  mocks.read
    .mockReset()
    .mockRejectedValue(
      new Error("Invalid frontmatter on line 3: Map keys must be unique."),
    );
  mount();
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent(
    "Invalid frontmatter on line 3: Map keys must be unique.",
  );
  expect(alert).toHaveTextContent(
    "Fix the YAML in the note to edit properties.",
  );
});

it("suggests property names and values already used in other notes", async () => {
  const user = userEvent.setup();
  mount();
  await user.click(await screen.findByRole("button", { name: "Add property" }));
  await user.type(
    await screen.findByRole("combobox", { name: "Property name" }),
    "bud",
  );
  expect(await screen.findByRole("option", { name: /budget/ })).toBeVisible();
  // The note has a status already, so it is not offered again.
  expect(screen.queryByRole("option", { name: /status/ })).toBeNull();
  await user.keyboard("{ArrowDown}{Enter}{Enter}");
  await waitFor(() =>
    expect(mocks.update).toHaveBeenCalledWith("v", "Note.md", { budget: "" }),
  );
  const status = await screen.findByRole("combobox", { name: "Status" });
  await user.click(status);
  await user.click(await screen.findByRole("option", { name: /active/ }));
  await waitFor(() =>
    expect(mocks.update).toHaveBeenCalledWith("v", "Note.md", {
      status: "active",
    }),
  );
});

function mountDate(date: string) {
  mocks.read.mockResolvedValue({ raw: "", body: "", values: { date } });
  const panel = (path: string) => (
    <QueryClientProvider client={client}>
      <PropertiesPanel vaultId="v" path={path} />
    </QueryClientProvider>
  );
  const client = new QueryClient();
  const view = render(panel("Note.md"));
  return { openNote: (path: string) => view.rerender(panel(path)) };
}
const typeDate = (field: HTMLElement, value: string) => {
  fireEvent.keyDown(field, { key: "2" });
  fireEvent.change(field, { target: { value } });
};

it("saves a complete date once and keeps the old one after half a date", async () => {
  mountDate("2027-01-04");
  const field = await screen.findByLabelText("Date");
  typeDate(field, "0002-03-15");
  fireEvent.blur(field);
  expect(field).toHaveValue("2027-01-04");
  expect(mocks.update).not.toHaveBeenCalled();
  typeDate(field, "2028-03-15");
  fireEvent.blur(field);
  await waitFor(() =>
    expect(mocks.update).toHaveBeenCalledWith("v", "Note.md", {
      date: "2028-03-15",
    }),
  );
  expect(mocks.update).toHaveBeenCalledTimes(1);
});

it.each(["next week", "2026-12-25T10:30", "2026-12-25"])(
  "leaves the date %s alone when the field is only visited",
  async (date) => {
    mountDate(date);
    const field = await screen.findByLabelText("Date");
    fireEvent.focus(field);
    fireEvent.blur(field);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(mocks.update).not.toHaveBeenCalled();
  },
);

it("saves a typed date to its own note when another note opens", async () => {
  const { openNote } = mountDate("2027-01-04");
  typeDate(await screen.findByLabelText("Date"), "2028-03-15");
  openNote("Other.md");
  await waitFor(() => expect(mocks.update).toHaveBeenCalledTimes(1));
  expect(mocks.update).toHaveBeenCalledWith("v", "Note.md", {
    date: "2028-03-15",
  });
});

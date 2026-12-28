import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { ClipPageDialog } from "@/features/library/clip-page-dialog";
import {
  readingPlace,
  saveReadingPlace,
} from "@/features/library/reading-place";

const mock = vi.hoisted(() => ({
  fetchPage: vi.fn(),
  saveClip: vi.fn(),
  cancelClip: vi.fn(async () => null),
}));
const records = vi.hoisted(() => vi.fn(async (): Promise<unknown[]> => []));
vi.mock("@/lib/copper", () => ({
  copper: { library: mock, search: { records } },
}));

const TEXT = "A long and calm sentence about the river. ".repeat(20);
const PAGE = {
  url: "https://example.com/a",
  html: true,
  body: `<title>River</title><article><p>${TEXT}</p><img src="/a.png"><p>${TEXT}</p></article>`,
};
const onSaved = vi.fn(async () => undefined);
const onClose = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  mock.fetchPage.mockResolvedValue(PAGE);
  mock.saveClip.mockResolvedValue({
    path: "Library/Inbox/River.md",
    missed: 0,
  });
});
const open = () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ClipPageDialog vaultId="v" onSaved={onSaved} onClose={onClose} />
    </QueryClientProvider>,
  );
  return userEvent.setup();
};

it("saves a page into the Library and shows the note", async () => {
  const user = open();
  expect(screen.getByLabelText("Web address")).toHaveFocus();
  await user.type(screen.getByLabelText("Web address"), "example.com/a{Enter}");
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(mock.fetchPage.mock.calls[0][2]).toBe("https://example.com/a");
  expect(mock.saveClip.mock.calls[0][2]).toMatchObject({
    title: "River",
    folder: "Library/Inbox",
    pictures: [{ url: "https://example.com/a.png" }],
  });
  expect(onSaved).toHaveBeenCalledWith({
    path: "Library/Inbox/River.md",
    missed: 0,
  });
  expect(mock.cancelClip).not.toHaveBeenCalled();
});

it("opens a new page at its start, also with the name of an old one", async () => {
  const path = "Library/Inbox/River.md";
  saveReadingPlace("v", path, { part: 0.5, line: 40 });
  localStorage.setItem(`read:v:${path}`, "400");
  const user = open();
  await user.type(screen.getByLabelText("Web address"), "example.com/a{Enter}");
  await waitFor(() => expect(onSaved).toHaveBeenCalled());
  expect(readingPlace("v", path)).toBeNull();
  expect(localStorage.getItem(`read:v:${path}`)).toBeNull();
});

it("leaves the pictures on their site when asked", async () => {
  const user = open();
  await user.click(screen.getByLabelText("Save its pictures too"));
  await user.type(
    screen.getByLabelText("Web address"),
    "https://example.com/a",
  );
  await user.click(screen.getByRole("button", { name: "Clip page" }));
  await waitFor(() => expect(mock.saveClip).toHaveBeenCalled());
  expect(mock.saveClip.mock.calls[0][2].pictures).toEqual([]);
});

it("says why a page failed and lets the user try again", async () => {
  mock.fetchPage.mockRejectedValueOnce(new Error("The page answered with 404"));
  const user = open();
  await user.type(screen.getByLabelText("Web address"), "example.com{Enter}");
  expect(await screen.findByRole("alert")).toHaveTextContent("404");
  expect(screen.getByRole("button", { name: "Clip page" })).toBeEnabled();
});

it("stops the download when it is canceled", async () => {
  mock.fetchPage.mockReturnValue(new Promise(() => undefined));
  const user = open();
  await user.type(screen.getByLabelText("Web address"), "example.com{Enter}");
  await user.click(screen.getByRole("button", { name: "Cancel" }));
  expect(mock.cancelClip).toHaveBeenCalledWith(mock.fetchPage.mock.calls[0][1]);
  expect(onClose).toHaveBeenCalled();
});

it("warns about a page that was saved before, and still lets it be saved", async () => {
  records.mockResolvedValue([
    {
      path: "Library/Inbox/River.md",
      title: "River",
      properties: { source: "https://www.example.com/a/" },
    },
  ]);
  const user = open();
  const field = screen.getByLabelText("Web address");
  await user.type(field, "example.com/a?utm_source=mail");
  expect(await screen.findByText(/You saved this page before/)).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Clip again" }));
  await waitFor(() => expect(mock.saveClip).toHaveBeenCalled());
});

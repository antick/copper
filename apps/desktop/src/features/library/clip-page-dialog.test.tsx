import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { ClipPageDialog } from "@/features/library/clip-page-dialog";

const mock = vi.hoisted(() => ({
  fetchPage: vi.fn(),
  saveClip: vi.fn(),
  cancelClip: vi.fn(async () => null),
}));
vi.mock("@/lib/copper", () => ({ copper: { library: mock } }));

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
  render(<ClipPageDialog vaultId="v" onSaved={onSaved} onClose={onClose} />);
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

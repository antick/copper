import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { CaptureWindow } from "@/capture/capture-window";
import { TooltipProvider } from "@/components/ui/tooltip";

vi.mock(
  "@/features/journal/journal-editor",
  () => import("@/features/journal/journal-editor-test-double"),
);
const mock = vi.hoisted(() => ({
  state: vi.fn(),
  close: vi.fn(async () => null),
  openMain: vi.fn(async () => null),
  createEntry: vi.fn(),
  copiedText: vi.fn(async (_start: boolean) => ""),
  note: vi.fn(async () => "Inbox/An idea.md"),
  createIssue: vi.fn(async () => ({})),
}));
vi.mock("@/lib/copper", () => ({
  copper: {
    capture: mock,
    tasks: {
      createIssue: mock.createIssue,
      listProjects: async () => [
        { id: "P-1", title: "Garden", archived: false },
        { id: "P-2", title: "Old", archived: true },
      ],
    },
    journal: { createEntry: mock.createEntry },
    system: { appInfo: async () => ({ platform: "linux" }) },
  },
}));

let show: (state: unknown) => void = () => undefined;
beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  mock.state.mockResolvedValue({ vault: { id: "v1", name: "Home" } });
  mock.createEntry.mockResolvedValue({});
  mock.copiedText.mockResolvedValue("");
  if (window.copperDesktop)
    window.copperDesktop.on = (_channel, handler) => {
      show = handler;
      return () => undefined;
    };
});
const open = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TooltipProvider>
        <CaptureWindow />
      </TooltipProvider>
    </QueryClientProvider>,
  );
const box = () => screen.findByRole("textbox", { name: "Journal entry" });

it("saves an entry, clears the text and closes", async () => {
  open();
  const user = userEvent.setup();
  await user.type(await box(), "An idea");
  expect(screen.getByText("Home")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(mock.close).toHaveBeenCalled());
  expect(mock.createEntry).toHaveBeenCalledWith("v1", "An idea");
  expect(await box()).toHaveValue("");
  expect(localStorage).toHaveLength(0);
});

it("keeps the text when saving fails and when the window is closed", async () => {
  mock.createEntry.mockRejectedValue(new Error("Disk full"));
  const { unmount } = open();
  const user = userEvent.setup();
  await user.type(await box(), "An idea");
  await user.click(screen.getByRole("button", { name: "Save" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Disk full");
  expect(mock.close).not.toHaveBeenCalled();
  unmount();
  open();
  await waitFor(async () => expect(await box()).toHaveValue("An idea"));
});

it("keeps each Vault's text apart", async () => {
  open();
  const user = userEvent.setup();
  await user.type(await box(), "For home");
  act(() => show({ vault: { id: "v2", name: "Work" } }));
  await waitFor(async () => expect(await box()).toHaveValue(""));
  act(() => show({ vault: { id: "v1", name: "Home" } }));
  await waitFor(async () => expect(await box()).toHaveValue("For home"));
});

it("asks for a Vault when there is none", async () => {
  mock.state.mockResolvedValue({ vault: null });
  open();
  await userEvent.click(
    await screen.findByRole("button", { name: "Open Copper" }),
  );
  expect(mock.openMain).toHaveBeenCalled();
});

it("saves a note, and remembers where text goes", async () => {
  const { unmount } = open();
  const user = userEvent.setup();
  await user.type(await box(), "An idea");
  await user.keyboard("{Control>}2{/Control}");
  expect(screen.getByRole("button", { name: "Note" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await user.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(mock.close).toHaveBeenCalled());
  expect(mock.note).toHaveBeenCalledWith("v1", "An idea");
  expect(mock.createEntry).not.toHaveBeenCalled();
  unmount();
  open();
  expect(await screen.findByRole("textbox", { name: "Note" })).toHaveValue("");
});

it("saves an issue with what the first line says", async () => {
  open();
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "Issue" }));
  await user.type(
    await screen.findByRole("textbox", { name: "Issue" }),
    "Call Sam 2027-01-05 !!! #work{Enter}About the lease",
  );
  await user.click(
    screen.getByRole("button", { name: "Keep “#work” in the title" }),
  );
  await user.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(mock.close).toHaveBeenCalled());
  expect(mock.createIssue).toHaveBeenCalledWith("v1", {
    title: "Call Sam 2027-01-05 !!! #work",
    due: null,
    labels: [],
    body: "About the lease",
  });
});

it("saves an issue with a project, a plan, an estimate and a repeat", async () => {
  open();
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "Issue" }));
  await user.type(
    await screen.findByRole("textbox", { name: "Issue" }),
    "Water ::Garden plan 2027-01-05 ~45m every 2 weeks",
  );
  await screen.findByRole("button", { name: "Keep “::Garden” in the title" });
  await user.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() =>
    expect(mock.createIssue).toHaveBeenCalledWith("v1", {
      title: "Water",
      due: null,
      labels: [],
      project: "P-1",
      planned: "2027-01-05",
      estimate: 45,
      repeat: "every 2 weeks",
    }),
  );
});

it("starts with copied text and forgets it when it was not changed", async () => {
  mock.copiedText.mockResolvedValueOnce("A quote");
  open();
  await waitFor(async () => expect(await box()).toHaveValue("A quote"));
  expect(localStorage).toHaveLength(0);
  await userEvent.click(screen.getByRole("button", { name: /^Close/ }));
  expect(mock.close).toHaveBeenCalled();
  expect(await box()).toHaveValue("");
  mock.copiedText.mockResolvedValueOnce("Another");
  act(() => show({ vault: { id: "v1", name: "Home" } }));
  await waitFor(async () => expect(await box()).toHaveValue("Another"));
  await userEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(mock.createEntry).toHaveBeenCalledWith("v1", "Another");
});

it("forgets untouched copied text when the desktop closed the window", async () => {
  mock.copiedText.mockResolvedValueOnce("Old");
  open();
  await waitFor(async () => expect(await box()).toHaveValue("Old"));
  mock.copiedText.mockResolvedValueOnce("New");
  act(() => show({ vault: { id: "v1", name: "Home" } }));
  await waitFor(async () => expect(await box()).toHaveValue("New"));
  await userEvent.type(await box(), "!");
  act(() => show({ vault: { id: "v1", name: "Home" } }));
  expect(await box()).toHaveValue("New!");
});

it("keeps untouched copied text when the window is already open", async () => {
  mock.copiedText.mockResolvedValueOnce("A quote");
  open();
  await waitFor(async () => expect(await box()).toHaveValue("A quote"));
  act(() => show({ vault: { id: "v1", name: "Home" }, open: true }));
  expect(await box()).toHaveValue("A quote");
  // It still counts as untouched, so closing forgets it.
  await userEvent.click(screen.getByRole("button", { name: /^Close/ }));
  expect(await box()).toHaveValue("");
});

it("keeps unsaved text instead of copied text", async () => {
  localStorage.setItem("copper:capture-draft:v1", "Mine");
  mock.copiedText.mockResolvedValue("Copied");
  open();
  await waitFor(async () => expect(await box()).toHaveValue("Mine"));
  expect(mock.copiedText).not.toHaveBeenCalled();
});

it("adds copied text at the cursor, or says there is none", async () => {
  open();
  await userEvent.type(await box(), "See: ");
  const add = screen.getByRole("button", { name: "Add copied text" });
  mock.copiedText.mockResolvedValue("");
  await userEvent.click(add);
  expect(await screen.findByRole("alert")).toHaveTextContent("no copied text");
  mock.copiedText.mockResolvedValue("a quote");
  await userEvent.click(add);
  await waitFor(async () => expect(await box()).toHaveValue("See: a quote"));
});

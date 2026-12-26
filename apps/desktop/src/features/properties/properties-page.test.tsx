import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NoticeBar } from "@/components/shell/notice";
import { PropertiesPage } from "@/features/properties/properties-page";

const mocks = vi.hoisted(() => ({
  records: vi.fn(),
  rename: vi.fn(),
  undoRename: vi.fn(),
  flush: vi.fn(),
}));
vi.mock("@/lib/copper", () => ({
  copper: { search: { records: mocks.records }, properties: mocks },
}));
vi.mock("@/lib/copper/events", () => ({ flushOpenDocuments: mocks.flush }));

const note = (title: string, properties: Record<string, unknown>) => ({
  path: `${title}.md`,
  title,
  snippet: "",
  tags: [],
  mtimeNs: 0,
  properties,
});
const onOpen = vi.fn();
const undoViews = vi.fn();
const onRenameInViews = vi.fn(() => ({ count: 1, undo: undoViews }));
beforeEach(() => {
  vi.clearAllMocks();
  mocks.flush.mockResolvedValue(undefined);
  mocks.records.mockResolvedValue([
    note("Trip", { status: "planning", tags: ["a"] }),
    note("Harbor", { status: "planning" }),
    note("Old", { status: "" }),
  ]);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <PropertiesPage
        vaultId="v"
        onOpen={onOpen}
        onRenameInViews={onRenameInViews}
      />
      <NoticeBar />
    </QueryClientProvider>,
  );
});

describe("properties page", () => {
  it("shows values and opens a note with one", async () => {
    const user = userEvent.setup();
    expect(
      await screen.findByRole("heading", { name: "status" }),
    ).toBeVisible();
    await user.click(screen.getByRole("button", { name: "planning 2 notes" }));
    await user.click(screen.getByRole("button", { name: "Harbor" }));
    expect(onOpen).toHaveBeenCalledWith("Harbor.md");
    expect(
      screen.getByRole("button", { name: "No value 1 note" }),
    ).toBeVisible();
    // Copper reads tags itself.
    await user.click(screen.getByRole("button", { name: /^tags/ }));
    expect(
      screen.getByRole("button", { name: /Rename in all notes/ }),
    ).toBeDisabled();
  });

  it("renames after showing how many notes change, and undoes", async () => {
    const user = userEvent.setup();
    mocks.rename.mockResolvedValue({
      changed: ["Trip.md", "Harbor.md"],
      taken: ["Old.md"],
      failed: [],
      undo: "token",
    });
    mocks.undoRename.mockResolvedValue({
      changed: ["Trip.md"],
      taken: [],
      failed: ["Harbor.md"],
    });
    await user.click(
      await screen.findByRole("button", { name: /Rename in all notes/ }),
    );
    const field = screen.getByLabelText("New name");
    await user.clear(field);
    await user.type(field, "a:b");
    expect(screen.getByRole("alert")).toHaveTextContent("colons");
    await user.clear(field);
    await user.type(field, "stage");
    await user.click(screen.getByRole("button", { name: "Rename in 3 notes" }));
    expect(mocks.flush.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.rename.mock.invocationCallOrder[0],
    );
    expect(mocks.rename).toHaveBeenCalledWith("v", "status", "stage");
    expect(
      await screen.findByText(
        /is now “stage” in 2 notes and 1 saved view\..*Old\.md/,
      ),
    ).toBeVisible();
    expect(onRenameInViews).toHaveBeenCalledWith("status", "stage");
    await user.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() =>
      expect(mocks.undoRename).toHaveBeenCalledWith("v", "token"),
    );
    expect(
      await screen.findByText(/back in 1 note\. 1 note changed since/),
    ).toBeVisible();
    expect(undoViews).toHaveBeenCalledTimes(1);
  });
});

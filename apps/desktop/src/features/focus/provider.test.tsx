import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterContextProvider,
} from "@tanstack/react-router";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { initial, parseFocus } from "../../../shared/focus";
import { FocusLink, FocusStatus, JournalFocus } from "./links";
import { FocusNavigationGuard, FocusProvider } from "./provider";

afterEach(() => {
  vi.restoreAllMocks();
});
function mount() {
  return render(
    <TooltipProvider>
      <FocusProvider vaultId="demo" show={vi.fn()}>
        <FocusLink
          target={{ key: "issue:AB-1", label: "Read", project: "Design" }}
        />
        <FocusStatus />
        <JournalFocus />
      </FocusProvider>
    </TooltipProvider>,
  );
}
it("serializes rapid status actions against the last saved revision and summarizes linked work", async () => {
  const writes: string[] = [];
  const revisions: unknown[] = [];
  vi.spyOn(
    window.copperDesktop as NonNullable<typeof window.copperDesktop>,
    "invoke",
  ).mockImplementation(async (cmd, args) => {
    if (cmd === "load_focus")
      return { data: { ...initial, journal: true }, revision: "0" };
    if (cmd === "save_focus") {
      revisions.push(args?.revision);
      writes.push(String(args?.raw));
      return String(writes.length);
    }
    return true;
  });
  const now = vi.spyOn(Date, "now").mockReturnValue(1700000000000);
  mount();
  fireEvent.click(await screen.findByLabelText("Start focus session"));
  now.mockReturnValue(1700000012000);
  fireEvent.click(screen.getByLabelText("Pause timer"));
  now.mockReturnValue(1700000112000);
  fireEvent.click(screen.getByLabelText("Stop and save"));
  await waitFor(() => expect(revisions).toEqual(["0", "1", "2"]));
  expect(parseFocus(writes[2]).sessions[0]).toMatchObject({
    seconds: 12,
    key: "issue:AB-1",
    project: "Design",
  });
  expect(screen.getByText(/Today’s focus · 12s/)).toBeInTheDocument();
});
it("exposes save conflicts and never overwrites a newer revision", async () => {
  const save = vi
    .fn()
    .mockRejectedValue(
      Object.assign(Error("Changed on disk"), { code: "focus_conflict" }),
    );
  vi.spyOn(
    window.copperDesktop as NonNullable<typeof window.copperDesktop>,
    "invoke",
  ).mockImplementation(async (cmd) =>
    cmd === "load_focus"
      ? { data: initial, revision: "0" }
      : cmd === "save_focus"
        ? save()
        : true,
  );
  mount();
  fireEvent.click(await screen.findByLabelText("Start focus session"));
  expect(await screen.findByRole("alert")).toHaveTextContent("Changed on disk");
  fireEvent.click(screen.getByLabelText("Stop and save"));
  await waitFor(() =>
    expect(screen.getByLabelText("Start focus session")).toBeInTheDocument(),
  );
  expect(save).toHaveBeenCalledTimes(1);
});

it("retries the latest unsaved snapshot using the last successful revision", async () => {
  const save = vi
    .fn()
    .mockResolvedValueOnce("1")
    .mockRejectedValueOnce(Error("Disk full"))
    .mockResolvedValueOnce("2");
  vi.spyOn(
    window.copperDesktop as NonNullable<typeof window.copperDesktop>,
    "invoke",
  ).mockImplementation(async (cmd, args) =>
    cmd === "load_focus"
      ? { data: initial, revision: "0" }
      : cmd === "save_focus"
        ? save(args)
        : true,
  );
  mount();
  fireEvent.click(await screen.findByLabelText("Start focus session"));
  fireEvent.click(screen.getByLabelText("Pause timer"));
  expect(await screen.findByRole("alert")).toHaveTextContent("Disk full");
  fireEvent.click(screen.getByText("Retry save"));
  await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  expect(save.mock.calls[2][0]).toEqual(save.mock.calls[1][0]);
  expect(save.mock.calls[2][0].revision).toBe("1");
  fireEvent.click(screen.getByLabelText("Resume timer"));
  await waitFor(() => expect(save.mock.calls[3][0].revision).toBe("2"));
});

it.each([true, false])(
  "protects a failed save until retry or explicit discard (discard: %s)",
  async (discard) => {
    const history = createMemoryHistory({ initialEntries: ["/"] });
    const router = createRouter({ routeTree: createRootRoute(), history });
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(discard);
    const save = vi
      .fn()
      .mockRejectedValueOnce(Error("Disk full"))
      .mockResolvedValue("1");
    vi.spyOn(
      window.copperDesktop as NonNullable<typeof window.copperDesktop>,
      "invoke",
    ).mockImplementation(async (cmd) =>
      cmd === "load_focus"
        ? { data: initial, revision: "0" }
        : cmd === "save_focus"
          ? save()
          : true,
    );
    render(
      <RouterContextProvider router={router}>
        <TooltipProvider>
          <FocusProvider vaultId="demo" show={vi.fn()}>
            <FocusNavigationGuard />
            <FocusLink
              target={{ key: "free", label: "Work", project: "Personal" }}
            />
          </FocusProvider>
        </TooltipProvider>
      </RouterContextProvider>,
    );
    fireEvent.click(await screen.findByLabelText("Start focus session"));
    await screen.findByRole("alert");
    history.push("/welcome");
    await waitFor(() => expect(confirm).toHaveBeenCalledOnce());
    if (!discard) {
      expect(history.location.pathname).toBe("/");
      expect(screen.getByText("Export recovery copy")).toBeVisible();
      fireEvent.click(screen.getByText("Retry save"));
      await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
      history.push("/welcome");
    }
    await waitFor(() => expect(history.location.pathname).toBe("/welcome"));
    expect(confirm).toHaveBeenCalledOnce();
  },
);

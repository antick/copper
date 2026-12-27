import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { NoticeBar, showNotice } from "@/components/shell/notice";
import { rememberStatus } from "@/features/tasks/status-undo";
import type { TaskIssue } from "@/lib/copper/tasks";

const issue = (id: string, status: string, rank: string) =>
  ({ id, status, rank, project: null }) as TaskIssue;
const issues = [issue("A-1", "todo", "a"), issue("A-2", "done", "b")];
afterEach(() => act(() => showNotice(null)));

it("puts an issue back in its status and place", async () => {
  const restore = vi.fn(async () => undefined);
  render(<NoticeBar />);
  const offer = rememberStatus(issues, ["A-1", "A-2"], restore);
  act(() => offer({ status: "done" }));
  // A-2 was done already, so only one issue moved.
  expect(screen.getByText("A-1 moved to Done.")).toBeVisible();
  await userEvent.click(screen.getByRole("button", { name: "Undo" }));
  expect(restore.mock.calls).toEqual([
    ["A-1", { status: "todo", rank: "a", undo: true }],
  ]);
});

it("says nothing without a new status or when the change failed", () => {
  render(<NoticeBar />);
  const offer = rememberStatus(issues, ["A-1"], vi.fn());
  act(() => {
    offer({ priority: "high" });
    offer({ status: "todo" });
    offer({ status: "done" }, ["A-1"]);
  });
  expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
});

it("reports an undo that failed", async () => {
  render(<NoticeBar />);
  const offer = rememberStatus(issues, ["A-1"], () =>
    Promise.reject(new Error("no")),
  );
  act(() => offer({ status: "done" }));
  await userEvent.click(screen.getByRole("button", { name: "Undo" }));
  await waitFor(() =>
    expect(
      screen.getByText("Couldn’t undo the change for 1 issue."),
    ).toBeVisible(),
  );
});

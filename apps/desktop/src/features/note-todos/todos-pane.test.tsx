import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NoticeBar } from "@/components/shell/notice";
import { takeNoteLine } from "@/features/editor/note-heading-requests";
import { dayLabel, groupTodos } from "@/features/note-todos/todo-groups";
import { TodosPane } from "@/features/note-todos/todos-pane";
import type { NoteTodoItem } from "@/lib/copper/note-todos";
import { localDay } from "../../../shared/local-day";
import { changeTodoLine, parseTodo } from "../../../shared/note-todos";

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  change: vi.fn(),
  toIssue: vi.fn(),
  indexFile: vi.fn(),
}));
vi.mock("@/lib/copper", () => ({
  copper: {
    noteTodos: mocks,
    search: { indexFile: mocks.indexFile },
  },
}));

const shifted = (days: number) => {
  const now = new Date();
  return localDay(
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + days),
  );
};
function todo(raw: string, line: number, path = "Work/plan.md"): NoteTodoItem {
  const parsed = parseTodo(raw, line);
  if (!parsed) throw new Error(raw);
  return { path, title: "Plan", ...parsed };
}
let todos: NoteTodoItem[];
beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.indexFile.mockResolvedValue(undefined);
  todos = [
    todo(`- [ ] Late [due:: ${shifted(-2)}]`, 1),
    todo(`- [ ] Now [due:: ${shifted(0)}] [priority:: high]`, 2),
    todo(`- [ ] Later [due:: ${shifted(1)}]`, 3),
    todo("- [ ] Someday", 4),
    todo("- [x] Finished", 5),
  ];
  mocks.list.mockImplementation(async () => todos);
  mocks.change.mockImplementation(async (_vault, item: NoteTodoItem, next) => {
    todos = todos.map((entry) =>
      entry.line === item.line
        ? todo(changeTodoLine(entry.raw, next), entry.line)
        : entry,
    );
    return ["", { path: item.path, hash: "x", size: 0, mtimeNs: 0 }];
  });
});
function show(props: Partial<Parameters<typeof TodosPane>[0]> = {}) {
  const onOpen = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TodosPane vaultId="v" onOpen={onOpen} {...props} />
      <NoticeBar />
    </QueryClientProvider>,
  );
  return onOpen;
}
const boxes = () =>
  screen.getAllByRole("checkbox").map((box) => box.getAttribute("aria-label"));

describe("to-dos view", () => {
  it("starts with what is due and lists the rest in the other views", async () => {
    const user = userEvent.setup();
    show();
    await screen.findByRole("checkbox", { name: "Late" });
    expect(boxes()).toEqual(["Late", "Now"]);
    await user.click(screen.getByRole("button", { name: /Upcoming/ }));
    expect(boxes()).toEqual(["Later"]);
    expect(screen.getByRole("heading", { name: "Tomorrow" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(boxes()).toEqual(["Finished"]);
    await user.click(screen.getByRole("button", { name: /^All/ }));
    expect(boxes()).toHaveLength(4);
    await user.type(screen.getByLabelText("Filter to-dos"), "some plan");
    expect(boxes()).toEqual(["Someday"]);
  });

  it("starts with everything when nothing has a date", async () => {
    todos = [todo("- [ ] Someday", 4)];
    show();
    expect(
      await screen.findByRole("checkbox", { name: "Someday" }),
    ).toBeVisible();
  });

  it("checks a to-do and undoes it by its new line", async () => {
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole("checkbox", { name: "Now" }));
    await waitFor(() => expect(boxes()).toEqual(["Late"]));
    await user.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(boxes()).toEqual(["Late", "Now"]));
    expect(mocks.change.mock.lastCall?.[1].raw).toMatch(/^- \[x\] Now/);
  });

  it("moves overdue to-dos to today and sets a date", async () => {
    const user = userEvent.setup();
    show();
    await user.click(
      await screen.findByRole("button", { name: "Move to today" }),
    );
    await waitFor(() => expect(todos[0]?.due).toBe(shifted(0)));
    await waitFor(() =>
      expect(screen.queryByRole("heading", { name: "Overdue" })).toBeNull(),
    );
    fireEvent.change(screen.getByLabelText("Due date of Now"), {
      target: { value: "" },
    });
    await waitFor(() => expect(todos[1]?.due).toBeNull());
  });

  it("moves the to-dos it can and offers to undo those", async () => {
    const user = userEvent.setup();
    const late = [-4, -3, -2].map((days, index) =>
      todo(`- [ ] Late ${index + 1} [due:: ${shifted(days)}]`, index + 1),
    );
    todos = late;
    const change = mocks.change.getMockImplementation();
    mocks.change.mockImplementation(async (vault, item, next) => {
      if (item.line === 2) throw new Error("This to-do changed");
      return change?.(vault, item, next);
    });
    show();
    await user.click(
      await screen.findByRole("button", { name: "Move to today" }),
    );
    expect(
      await screen.findByText(
        "Moved 2 to-dos to today. Couldn’t change 1 to-do: This to-do changed",
      ),
    ).toBeVisible();
    expect(todos.map(({ due }) => due)).toEqual([
      shifted(0),
      shifted(-3),
      shifted(0),
    ]);
    await user.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() =>
      expect(todos.map(({ due }) => due)).toEqual(late.map(({ due }) => due)),
    );
  });

  it("reports a saved change as done while the index is busy", async () => {
    const user = userEvent.setup();
    mocks.indexFile.mockRejectedValue(new Error("database is locked"));
    show();
    await user.click(await screen.findByRole("checkbox", { name: "Now" }));
    expect(await screen.findByText("To-do done.")).toBeVisible();
  });

  it("saves a typed date once, when it is complete", async () => {
    show();
    const field =
      await screen.findByLabelText<HTMLInputElement>("Due date of Now");
    const type = (key: string, value: string) => {
      fireEvent.keyDown(field, { key });
      fireEvent.change(field, { target: { value } });
    };
    // What a browser reports while someone types 2028-03-15.
    type("0", "");
    type("2", "0002-03-15");
    type("0", "0020-03-15");
    expect(mocks.change).not.toHaveBeenCalled();
    type("8", "2028-03-15");
    fireEvent.blur(field);
    await waitFor(() => expect(todos[1]?.due).toBe("2028-03-15"));
    expect(mocks.change).toHaveBeenCalledTimes(1);
  });

  it("keeps the date when typing stops halfway or is canceled", async () => {
    show();
    const field =
      await screen.findByLabelText<HTMLInputElement>("Due date of Now");
    fireEvent.keyDown(field, { key: "2" });
    fireEvent.change(field, { target: { value: "0002-03-15" } });
    fireEvent.blur(field);
    expect(field).toHaveValue(shifted(0));
    fireEvent.keyDown(field, { key: "Backspace" });
    fireEvent.change(field, { target: { value: "" } });
    fireEvent.keyDown(field, { key: "Escape" });
    fireEvent.blur(field);
    expect(field).toHaveValue(shifted(0));
    expect(mocks.change).not.toHaveBeenCalled();
    // Clearing the field and leaving it removes the date.
    fireEvent.keyDown(field, { key: "Delete" });
    fireEvent.change(field, { target: { value: "" } });
    fireEvent.keyDown(field, { key: "Enter" });
    await waitFor(() => expect(todos[1]?.due).toBeNull());
  });

  it("reads the list again when a to-do changed in its note", async () => {
    const user = userEvent.setup();
    mocks.change.mockRejectedValue(new Error("This to-do changed"));
    show();
    await user.click(await screen.findByRole("checkbox", { name: "Now" }));
    expect(await screen.findByText(/This to-do changed/)).toBeVisible();
    expect(mocks.list).toHaveBeenCalledTimes(2);
  });

  it("opens the note at the line and turns a to-do into an issue", async () => {
    const user = userEvent.setup();
    const onOpenIssue = vi.fn();
    mocks.toIssue.mockResolvedValue({
      issue: { id: "ISSUE-9" },
      note: ["", {}],
    });
    const onOpen = show({ onOpenIssue });
    await user.click(await screen.findByRole("button", { name: /^Now/ }));
    expect(onOpen).toHaveBeenCalledWith("Work/plan.md");
    expect(takeNoteLine("v", "Work/plan.md")).toMatchObject({ line: 2 });
    await user.click(screen.getByRole("button", { name: "Actions for Now" }));
    await user.click(
      await screen.findByRole("menuitem", { name: "Turn into issue" }),
    );
    await screen.findByText(/ISSUE-9 created/);
    await user.click(screen.getByRole("button", { name: "Open" }));
    expect(onOpenIssue).toHaveBeenCalledWith("ISSUE-9");
  });
});

describe("grouping", () => {
  it("names near days by weekday and far days by date", () => {
    expect(dayLabel("2026-12-26", "2026-12-25")).toBe("Tomorrow");
    expect(dayLabel("2026-12-28", "2026-12-25")).toMatch(/Monday/);
    expect(dayLabel("2027-01-20", "2026-12-25")).toMatch(/2027/);
  });

  it("puts urgent work first within a day", () => {
    const day = "2026-12-25";
    const [group] = groupTodos(
      [
        todo(`- [ ] plain [due:: ${day}]`, 1),
        todo(`- [ ] fast [due:: ${day}] [priority:: urgent]`, 2),
      ],
      "today",
      day,
    );
    expect(group?.todos.map(({ text }) => text)).toEqual(["fast", "plain"]);
  });
});

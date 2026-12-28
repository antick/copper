import { EditorView } from "@codemirror/view";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useReducer, useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { queryClient as appClient } from "@/app/query-client";
import { NoticeBar } from "@/components/shell/notice";
import { TooltipProvider } from "@/components/ui/tooltip";
import { changeNote } from "@/features/note-views/queries";
import {
  initialTaskTabsState,
  taskTabsReducer,
} from "@/features/tasks/task-tabs";
import { TasksWorkspace } from "@/features/tasks/tasks-workspace";
import { forgetDrafts } from "@/features/tasks/use-draft";
import { handleVaultFileSystemEvent } from "@/lib/copper/events";
import type { TasksTabTarget } from "@/lib/copper/settings";
import type { IssueViewDefinition } from "@/lib/copper/task-settings";
import type {
  CreateIssueInput,
  TaskIssue,
  UpdateIssueInput,
  UpdateProjectInput,
} from "@/lib/copper/tasks";
import { localDay } from "../../../shared/local-day";
import { addDays } from "../../../shared/repeat";

const store = vi.hoisted(() => ({
  issues: [] as TaskIssue[],
  projects: [] as Record<string, unknown>[],
  answer: vi.fn(),
  release: vi.fn(),
  update: vi.fn(),
  createError: "",
  create: vi.fn(),
  saving: undefined as Promise<void> | undefined,
}));
vi.mock("@/lib/copper", () => ({
  copper: {
    tasks: {
      listIssues: async () => [...store.issues],
      listProjects: async () => [...store.projects],
      getIssue: async (_vault: string, id: string) =>
        store.issues.find((issue) => issue.id === id),
      getProject: async (_vault: string, id: string) =>
        store.projects.find((project) => project.id === id),
      issueActivity: async () => [
        { at: "2026-12-28T09:00:00Z", field: "created" },
        {
          at: "2026-12-28T10:00:00Z",
          by: "Robot",
          field: "priority",
          from: "low",
          to: "high",
        },
      ],
      updateIssue: async (
        _vault: string,
        id: string,
        input: UpdateIssueInput,
      ) => {
        store.update(id, input);
        const at = store.issues.findIndex((issue) => issue.id === id);
        store.issues[at] = { ...store.issues[at], ...input } as TaskIssue;
        return store.issues[at];
      },
      createIssue: async (_vault: string, input: CreateIssueInput) => {
        store.create(input);
        await store.saving;
        if (store.createError) throw new Error(store.createError);
        const issue = make(`T-${store.issues.length + 1}`, input as never);
        store.issues.push(issue);
        return issue;
      },
      updateProject: async (
        _vault: string,
        id: string,
        input: UpdateProjectInput,
      ) => {
        const at = store.projects.findIndex((project) => project.id === id);
        store.projects[at] = { ...store.projects[at], ...input };
        return store.projects[at];
      },
      answerIssue: store.answer,
      releaseIssue: store.release,
    },
    search: { indexFile: async () => undefined },
  },
}));

const today = localDay();
function make(id: string, fields: Partial<TaskIssue> = {}): TaskIssue {
  return {
    path: `${id}.md`,
    id,
    title: `Title ${id}`,
    status: "todo",
    priority: "none",
    project: null,
    labels: [],
    due: null,
    rank: id,
    created: "",
    updated: `${today}T08:00:00.000Z`,
    ...fields,
  };
}

function Host({ target }: { target: TasksTabTarget }) {
  const [tabs, dispatch] = useReducer(taskTabsReducer, {
    ...initialTaskTabsState,
    tabs: [{ ...initialTaskTabsState.tabs[0], target }],
  });
  const [views, setViews] = useState<IssueViewDefinition[]>([]);
  return (
    <TasksWorkspace
      vaultId="v"
      tabsState={tabs}
      onTabsAction={dispatch}
      views={views}
      onViewsChange={setViews}
    />
  );
}
const open = (
  target: TasksTabTarget = {
    kind: "destination",
    destination: "all",
    view: "list",
  },
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } }),
) => {
  render(
    <QueryClientProvider client={client}>
      <TooltipProvider>
        <Host target={target} />
        <NoticeBar />
      </TooltipProvider>
    </QueryClientProvider>,
  );
  return userEvent.setup();
};
const rows = () =>
  screen
    .getAllByRole("row")
    .slice(1)
    .map((row) => within(row).getAllByRole("cell")[0].textContent);

beforeEach(() => {
  forgetDrafts();
  store.saving = undefined;
  store.create.mockClear();
  vi.clearAllMocks();
  appClient.clear();
  store.createError = "";
  store.projects = [
    {
      path: "site.md",
      id: "site",
      title: "Site",
      status: "started",
      labels: [],
      start: null,
      target: null,
      review: "every 2 weeks",
      counts: {},
    },
  ];
  store.issues = [
    make("T-1", { priority: "high", planned: addDays(today, -1) }),
    make("T-2", { parent: "T-1", status: "done" }),
    make("T-3", { parent: "T-1", blockedBy: ["T-4"], project: "site" }),
    make("T-4", { labels: ["ui"], repeat: "every week" }),
  ];
});

it("nests, folds and marks issues in the list", async () => {
  const user = open();
  await screen.findByText("Title T-1");
  expect(rows()).toEqual(["T-1", "T-2", "T-3", "T-4"]);
  expect(screen.getByText("Blocked. Waits for T-4")).toBeInTheDocument();
  expect(screen.getByText(/^was /)).toBeInTheDocument();
  const fold = screen.getByRole("button", { name: "Sub-issues of T-1" });
  await user.click(fold);
  expect(fold).toHaveAttribute("aria-expanded", "false");
  expect(rows()).toEqual(["T-1", "T-4"]);
  screen.getAllByRole("row")[1].focus();
  await user.keyboard("{ArrowRight}");
  expect(rows()).toHaveLength(4);
});

it("goes through nested issues in the order of the list", async () => {
  store.issues.push(make("T-5", { parent: "T-1" }));
  const user = open();
  await screen.findByText("Title T-1");
  expect(rows()).toEqual(["T-1", "T-2", "T-3", "T-5", "T-4"]);
  await user.click(screen.getByRole("button", { name: "Sub-issues of T-1" }));
  fireEvent.keyDown(document.body, { key: "j" });
  expect(await screen.findByDisplayValue("Title T-1")).toBeVisible();
  fireEvent.keyDown(document.body, { key: "j" });
  // The folded sub-issues are left out.
  expect(await screen.findByDisplayValue("Title T-4")).toBeVisible();
});

it("filters, saves the filters as a view and opens it again", async () => {
  const user = open();
  await screen.findByText("Title T-1");
  await user.click(screen.getByRole("button", { name: /^Filter/ }));
  await user.click(
    await screen.findByRole("menuitemcheckbox", { name: "Ready now" }),
  );
  await user.keyboard("{Escape}");
  expect(rows()).toEqual(["T-1", "T-4"]);
  await user.click(screen.getByRole("button", { name: "Save view" }));
  await user.type(
    screen.getByRole("textbox", { name: "Name of the view" }),
    "Startable{Enter}",
  );
  const views = await screen.findByRole("list", { name: "Issue views" });
  const view = within(views).getByRole("button", { name: "Startable" });
  expect(view).toHaveAttribute("data-selected", "true");
  await user.click(screen.getByRole("button", { name: "All issues" }));
  expect(rows()).toHaveLength(4);
  await user.click(view);
  await waitFor(() => expect(rows()).toEqual(["T-1", "T-4"]));
  await user.click(screen.getByRole("button", { name: "Ready now" }));
  expect(rows()).toHaveLength(4);
  await user.click(screen.getByRole("button", { name: "Update view" }));
  expect(
    screen.queryByRole("button", { name: "Update view" }),
  ).not.toBeInTheDocument();
});

it("saves a view inside a project with only its issues", async () => {
  store.issues.push(make("T-5", { project: "site" }));
  const user = open({ kind: "project", project: "site", view: "issues" });
  await screen.findByText("Title T-5");
  await user.click(screen.getByRole("button", { name: /^Filter/ }));
  await user.click(
    await screen.findByRole("menuitemcheckbox", { name: "Ready now" }),
  );
  await user.keyboard("{Escape}");
  expect(rows()).toEqual(["T-5"]);
  await user.click(screen.getByRole("button", { name: "Save view" }));
  await user.type(
    screen.getByRole("textbox", { name: "Name of the view" }),
    "Site now{Enter}",
  );
  const views = await screen.findByRole("list", { name: "Issue views" });
  const view = within(views).getByRole("button", { name: "Site now" });
  expect(view).toHaveAttribute("data-selected", "true");
  await waitFor(() => expect(rows()).toEqual(["T-5"]));
  // The same after another page.
  await user.click(screen.getByRole("button", { name: "All issues" }));
  await waitFor(() => expect(rows()).toHaveLength(5));
  await user.click(view);
  await waitFor(() => expect(rows()).toEqual(["T-5"]));
});

it("offers to clear filters that leave nothing", async () => {
  store.issues = [make("T-1", { status: "backlog" })];
  const user = open();
  await screen.findByText("Title T-1");
  await user.click(screen.getByRole("button", { name: /^Filter/ }));
  await user.click(
    await screen.findByRole("menuitemcheckbox", { name: "Ready now" }),
  );
  await user.keyboard("{Escape}");
  await user.click(screen.getByRole("button", { name: "Clear filters" }));
  expect(rows()).toEqual(["T-1"]);
});

it("links issues, adds sub-issues and shows the history", async () => {
  const user = open({ kind: "issue", issue: "T-1" });
  const children = await screen.findByRole("region", { name: "Sub-issues" });
  expect(children).toHaveTextContent("1 of 2 done");
  await user.click(
    within(children).getByRole("button", { name: "Add a sub-issue" }),
  );
  await user.type(
    screen.getByRole("textbox", { name: "Title of the sub-issue" }),
    "Another{Enter}",
  );
  expect(await within(children).findByText("Another")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Add a blocker" }));
  await user.type(
    screen.getByRole("combobox", { name: "Find an issue" }),
    "T-4{Enter}",
  );
  expect(store.update).toHaveBeenCalledWith("T-1", { blockedBy: ["T-4"] });
  await user.click(
    await screen.findByRole("button", { name: "No longer wait for T-4" }),
  );
  expect(store.update).toHaveBeenLastCalledWith("T-1", { blockedBy: [] });
  const history = await screen.findByRole("region", { name: "Activity" });
  expect(history).toHaveTextContent(
    "Robot changed the priority from Low to High",
  );
  expect(history).toHaveTextContent("You created the issue");
});

it("keeps the chosen issue of the list in view", async () => {
  const shown: (string | null)[] = [];
  const { scrollIntoView } = HTMLElement.prototype;
  HTMLElement.prototype.scrollIntoView = function () {
    if (this.getAttribute("role") === "option") shown.push(this.id);
  };
  const user = open({ kind: "issue", issue: "T-1" });
  await user.click(
    await screen.findByRole("button", { name: "Add a blocker" }),
  );
  const field = screen.getByRole("combobox", { name: "Find an issue" });
  await user.type(field, "{ArrowDown}");
  const chosen = field.getAttribute("aria-activedescendant");
  expect(chosen).toBeTruthy();
  expect(shown.at(-1)).toBe(chosen);
  HTMLElement.prototype.scrollIntoView = scrollIntoView;
});

it("adds a sub-issue once and keeps the title that is typed next", async () => {
  let saved: () => void = () => undefined;
  store.saving = new Promise((resolve) => {
    saved = resolve;
  });
  const user = open({ kind: "issue", issue: "T-1" });
  await user.click(
    await screen.findByRole("button", { name: "Add a sub-issue" }),
  );
  const field = screen.getByRole("textbox", { name: "Title of the sub-issue" });
  await user.type(field, "First{Enter}{Enter}");
  await user.clear(field);
  await user.type(field, "Second");
  await act(async () => saved());
  const children = screen.getByRole("region", { name: "Sub-issues" });
  expect(await within(children).findByText("First")).toBeInTheDocument();
  expect(store.create).toHaveBeenCalledTimes(1);
  expect(field).toHaveValue("Second");
  await user.type(field, "{Enter}");
  await waitFor(() => expect(field).toHaveValue(""));
  expect(store.create).toHaveBeenCalledTimes(2);
});

describe("unsent text of an issue", () => {
  const children = () =>
    within(screen.getByRole("region", { name: "Sub-issues" }));
  const title = () => screen.getByRole("textbox", { name: "Issue title" });
  const comment = () => screen.getByRole("textbox", { name: "New comment" });
  const child = () =>
    screen.queryByRole("textbox", { name: "Title of the sub-issue" });

  it("stays with its issue when a related one opens", async () => {
    const user = open();
    // An issue that was open before shows at once.
    await user.click(await screen.findByText("Title T-3"));
    await screen.findByRole("dialog");
    await user.click(screen.getByRole("button", { name: "Close issue" }));
    await user.click(await screen.findByText("Title T-1"));
    await screen.findByRole("dialog");
    await user.type(comment(), "For one");
    await user.click(screen.getByRole("button", { name: "Add a sub-issue" }));
    await user.type(child() as HTMLElement, "Buy paint");
    await user.click(children().getByRole("button", { name: /T-3/ }));
    await waitFor(() => expect(title()).toHaveValue("Title T-3"));
    expect(comment()).toHaveValue("");
    expect(child()).toBeNull();
    await user.click(screen.getByRole("button", { name: "Close issue" }));
    await user.click(await screen.findByText("Title T-1"));
    await waitFor(() => expect(title()).toHaveValue("Title T-1"));
    expect(comment()).toHaveValue("For one");
    expect(child()).toHaveValue("Buy paint");
    await user.type(child() as HTMLElement, "{Enter}");
    expect(store.create).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Buy paint", parent: "T-1" }),
    );
  });

  it("stays in a tab under another issue", async () => {
    const user = open({ kind: "issue", issue: "T-1" });
    await user.type(
      await screen.findByRole("textbox", { name: "New comment" }),
      "For one",
    );
    const tab = title();
    await user.click(children().getByRole("button", { name: /T-3/ }));
    const peek = within(await screen.findByRole("dialog"));
    await waitFor(() =>
      expect(peek.getByRole("textbox", { name: "Issue title" })).toHaveValue(
        "Title T-3",
      ),
    );
    expect(tab).toBeInTheDocument();
    expect(tab).toHaveValue("Title T-1");
    await user.click(peek.getByRole("button", { name: "Close issue" }));
    expect(comment()).toHaveValue("For one");
  });

  it("is the same in a tab and over it", async () => {
    const user = open({ kind: "issue", issue: "T-1" });
    await user.type(
      await screen.findByRole("textbox", { name: "New comment" }),
      "For one",
    );
    const tab = comment();
    await user.click(children().getByRole("button", { name: /T-3/ }));
    const peek = () => within(screen.getByRole("dialog"));
    const shown = () => peek().getByRole("textbox", { name: "Issue title" });
    await waitFor(() => expect(shown()).toHaveValue("Title T-3"));
    await user.click(
      within(peek().getByRole("region", { name: "Parent issue" })).getByRole(
        "button",
        { name: /T-1/ },
      ),
    );
    await waitFor(() => expect(shown()).toHaveValue("Title T-1"));
    const over = peek().getByRole("textbox", { name: "New comment" });
    expect(over).toHaveValue("For one");
    await user.type(over, " more");
    expect(tab).toHaveValue("For one more");
    await user.clear(over);
    expect(tab).toHaveValue("");
  });

  it("goes with Escape, and the issue stays open", async () => {
    const user = open();
    await user.click(await screen.findByText("Title T-1"));
    await user.click(
      await screen.findByRole("button", { name: "Add a sub-issue" }),
    );
    await user.type(child() as HTMLElement, "Buy{Escape}");
    expect(child()).toBeNull();
    expect(screen.getByRole("dialog")).toBeVisible();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});

it("sets a repeat by its parts and names an unknown one", async () => {
  store.issues[0] = make("T-1", { due: "2026-12-31", repeat: "at full moon" });
  const user = open({ kind: "issue", issue: "T-1" });
  await user.click(await screen.findByRole("button", { name: "Repeat" }));
  expect(screen.getByText(/Copper does not know “at full moon”/)).toBeVisible();
  await user.selectOptions(screen.getByRole("combobox", { name: "Unit" }), [
    "month",
  ]);
  await user.selectOptions(screen.getByRole("combobox", { name: /^On/ }), [
    "last",
  ]);
  await user.click(
    screen.getByRole("checkbox", { name: "Count from the day it is done" }),
  );
  await user.click(screen.getByRole("button", { name: "Save" }));
  expect(store.update).toHaveBeenCalledWith("T-1", {
    repeat: "every month on the last day when done",
  });
});

it("answers a question and asks for a reason before changes", async () => {
  store.issues = [
    make("T-1", {
      claimedBy: "Robot",
      waiting: {
        kind: "question",
        text: "Which photo?",
        options: ["Coast"],
        by: "Robot",
        at: "2026-12-28T09:00:00Z",
      },
    }),
    make("T-2", {
      waiting: { kind: "review", text: "Ready", by: "Robot", at: "" },
    }),
    make("T-3", { claimedBy: "Robot" }),
  ];
  const user = open({
    kind: "destination",
    destination: "waiting",
    view: "list",
  });
  const question = await screen.findByRole("article", {
    name: "T-1 waits for you",
  });
  await user.click(within(question).getByRole("button", { name: "Coast" }));
  expect(store.answer).toHaveBeenCalledWith("v", "T-1", "answer", "Coast");
  const check = screen.getByRole("article", { name: "T-2 waits for you" });
  await user.click(
    within(check).getByRole("button", { name: "Ask for changes" }),
  );
  expect(within(check).getByRole("alert")).toHaveTextContent("should change");
  expect(store.answer).toHaveBeenCalledTimes(1);
  store.answer.mockRejectedValueOnce(new Error("Disk full"));
  await user.click(within(check).getByRole("button", { name: "Approve" }));
  expect(await within(check).findByRole("alert")).toHaveTextContent(
    "Disk full",
  );
  await user.click(screen.getByRole("button", { name: "Release" }));
  expect(store.release).toHaveBeenCalledWith("v", "T-3");
});

it("reviews a project and names a missing next step", async () => {
  const user = open({
    kind: "destination",
    destination: "review",
    view: "list",
  });
  const card = await screen.findByRole("article", { name: "Site" });
  expect(card).toHaveTextContent("1 open · 0 ready · 1 blocked");
  expect(card).toHaveTextContent("No issue is ready");
  await user.click(within(card).getByRole("button", { name: "Reviewed" }));
  await screen.findByText("Nothing is due");
  expect(store.projects[0].reviewed).toBe(today);
});

it("presses a button with Enter where no list is shown", async () => {
  const user = open({
    kind: "destination",
    destination: "review",
    view: "list",
  });
  const card = await screen.findByRole("article", { name: "Site" });
  within(card).getByRole("button", { name: "Reviewed" }).focus();
  await user.keyboard("{Enter}");
  await screen.findByText("Nothing is due");
  await user.keyboard("j");
  expect(screen.queryByLabelText("Issue title")).toBeNull();
});

it("goes only through the issues that the board shows", async () => {
  const user = open({ kind: "destination", destination: "all", view: "board" });
  await screen.findByText("Title T-1");
  await user.click(screen.getByRole("button", { name: /Filter/ }));
  await user.click(
    await screen.findByRole("menuitemradio", { name: "Completed" }),
  );
  await waitFor(() => expect(screen.queryByText("Title T-1")).toBeNull());
  await user.keyboard("j");
  expect(await screen.findByLabelText("Issue title")).toHaveValue("Title T-2");
});

it("takes the error of a duplicate away, and tries the duplicate again", async () => {
  store.issues = [make("T-1", { repeat: "now and then", estimate: 9999 })];
  store.createError = "The disk is full";
  const user = open();
  fireEvent.contextMenu(await screen.findByText("Title T-1"));
  await user.click(await screen.findByRole("menuitem", { name: "Duplicate" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "The disk is full",
  );
  store.createError = "";
  await user.click(screen.getByRole("button", { name: "Retry" }));
  await waitFor(() => expect(store.issues).toHaveLength(2));
  expect(store.issues[1]).toMatchObject({ title: "Title T-1" });
  expect(store.issues[1]).not.toHaveProperty("repeat");
  expect(store.issues[1]).not.toHaveProperty("estimate");
  await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
});

it("shows the restored text of an issue that was open before", async () => {
  store.issues = [make("T-1", { body: "# Title T-1\n\nNew words\n" })];
  const client = new QueryClient();
  const user = open(undefined, client);
  const description = () =>
    screen.findByRole("textbox", { name: "Issue description" });
  await user.click(await screen.findByText("Title T-1"));
  expect(await description()).toHaveTextContent("New words");
  const restore = (text: string) =>
    act(() =>
      changeNote(client, "v", "T-1.md", async () => {
        store.issues = [make("T-1", { body: `# Title T-1\n\n${text}\n` })];
        return [text, { path: "T-1.md", hash: "h", size: 1, mtimeNs: 1 }];
      }),
    );
  // While it is open, and after it was closed.
  await restore("Old words");
  expect(await description()).toHaveTextContent("Old words");
  await user.click(screen.getByRole("button", { name: "Close issue" }));
  await restore("Older words");
  await user.click(await screen.findByText("Title T-1"));
  expect(await description()).toHaveTextContent("Older words");
});

it("shows a description that another program wrote, but keeps typed text", async () => {
  store.issues = [make("T-1", { body: "# Title T-1\n\nMine\n" })];
  const user = open(undefined, appClient);
  const outside = (text: string) => {
    store.issues = [make("T-1", { body: `# Title T-1\n\n${text}\n` })];
    return act(() =>
      handleVaultFileSystemEvent("v", { type: "modified", path: "T-1.md" }),
    );
  };
  const description = () =>
    screen.findByRole("textbox", { name: "Issue description" });
  await user.click(await screen.findByText("Title T-1"));
  const editor = await description();
  // The event of a save by Copper changes nothing.
  await outside("Mine");
  expect(editor).toBeInTheDocument();
  editor.focus();
  await outside("From a tool");
  expect(editor).toHaveFocus();
  await user.keyboard("c");
  expect(screen.queryByRole("dialog", { name: /New issue/ })).toBeNull();
  expect(await description()).toHaveTextContent("From a tool");
  await user.click(screen.getByRole("button", { name: "Close issue" }));
  await outside("Later");
  await user.click(await screen.findByText("Title T-1"));
  expect(await description()).toHaveTextContent("Later");
  const view = EditorView.findFromDOM(await description());
  act(() => view?.dispatch({ changes: { from: 0, insert: "Typed " } }));
  await outside("Again");
  expect(await description()).toHaveTextContent("Typed Later");
});

it("reads more values from the title of a new issue", async () => {
  const user = open();
  await screen.findByText("Title T-1");
  await user.click(screen.getByRole("button", { name: "New issue" }));
  await user.type(
    screen.getByRole("textbox", { name: "New issue title" }),
    "Order paper ::Site ~45m every 2 weeks",
  );
  const found = screen.getByRole("list", { name: "Read from the title" });
  expect(found).toHaveTextContent("Site45 minevery 2 weeks");
  await user.click(screen.getByRole("button", { name: "Create issue" }));
  await waitFor(() => expect(store.issues).toHaveLength(5));
  expect(store.issues[4]).toMatchObject({
    title: "Order paper",
    project: "site",
    estimate: 45,
    repeat: "every 2 weeks",
  });
});

it("uses the project of the title, until the user picks one in the form", async () => {
  store.projects.push({
    ...store.projects[0],
    path: "garden.md",
    id: "garden",
    title: "Garden plan",
  });
  const user = open({ kind: "project", project: "site", view: "issues" });
  const type = async (title: string) => {
    await user.click(
      (await screen.findAllByRole("button", { name: "New issue" }))[0],
    );
    await user.type(
      screen.getByRole("textbox", { name: "New issue title" }),
      title,
    );
  };
  const create = () =>
    user.click(screen.getByRole("button", { name: "Create issue" }));
  store.projects[0].workflow = [
    { id: "todo", label: "Todo", category: "unstarted" },
    { id: "site--qa", label: "QA", category: "started" },
    { id: "done", label: "Done", category: "completed" },
  ];
  await type("Order paper");
  const status = () => screen.getByRole("button", { name: /Issue status/ });
  await user.click(status());
  await user.click(await screen.findByRole("menuitemradio", { name: "QA" }));
  await user.type(
    screen.getByRole("textbox", { name: "New issue title" }),
    " ::Garden plan",
  );
  // The other project has no such column.
  expect(status()).toHaveTextContent("Todo");
  expect(
    screen.getByRole("button", { name: /Issue project/ }),
  ).toHaveTextContent("Garden plan");
  await create();
  await waitFor(() => expect(store.issues).toHaveLength(5));
  expect(store.issues[4]).toMatchObject({
    title: "Order paper",
    project: "garden",
    status: "todo",
  });
  await user.click(screen.getByRole("button", { name: "Close issue" }));
  await type("Buy seeds 2030-01-04 !! ::Garden plan");
  await user.click(screen.getByRole("button", { name: /Issue project/ }));
  await user.click(await screen.findByRole("menuitemradio", { name: "Site" }));
  await create();
  await waitFor(() => expect(store.issues).toHaveLength(6));
  expect(store.issues[5]).toMatchObject({
    title: "Buy seeds",
    project: "site",
    due: "2030-01-04",
    priority: "medium",
  });
});

it("renames, moves and removes saved views", async () => {
  const user = open();
  await screen.findByText("Title T-1");
  for (const [filter, name] of [
    ["Ready now", "First"],
    ["Ready now", "Second"],
  ]) {
    await user.click(screen.getByRole("button", { name: "All issues" }));
    await user.click(screen.getByRole("button", { name: /^Filter/ }));
    await user.click(
      await screen.findByRole("menuitemcheckbox", { name: filter }),
    );
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "Save view" }));
    await user.type(
      screen.getByRole("textbox", { name: "Name of the view" }),
      `${name}{Enter}`,
    );
  }
  const list = () => screen.queryByRole("list", { name: "Issue views" });
  const names = () =>
    within(list() as HTMLElement)
      .getAllByRole("button")
      .map((view) => view.textContent);
  const choose = async (view: string, action: string) => {
    fireEvent.contextMenu(
      within(list() as HTMLElement).getByRole("button", { name: view }),
    );
    await user.click(await screen.findByRole("menuitem", { name: action }));
  };
  expect(names()).toEqual(["First", "Second"]);
  await choose("Second", "Move up");
  expect(names()).toEqual(["Second", "First"]);
  await choose("First", "Rename…");
  const field = await screen.findByRole("textbox", {
    name: "New name of First",
  });
  await user.clear(field);
  await user.type(field, "Startable{Enter}");
  expect(names()).toEqual(["Second", "Startable"]);
  // The view that is open goes away, and all issues show again.
  expect(
    within(list() as HTMLElement).getByRole("button", { name: "Second" }),
  ).toHaveAttribute("data-selected", "true");
  await choose("Second", "Remove view");
  expect(names()).toEqual(["Startable"]);
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "All issues" })).toHaveAttribute(
      "data-selected",
      "true",
    ),
  );
});

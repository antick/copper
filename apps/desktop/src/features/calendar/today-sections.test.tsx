import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { registerCommand } from "@/app/commands/registry";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { CalendarItem } from "@/features/calendar/items";
import { TodayPage } from "@/features/calendar/today-page";
import { TODAY_SECTIONS } from "@/features/calendar/today-sections";
import { validateInvocation } from "@/lib/copper/command-contract";
import { normalizeVaultSession } from "@/lib/copper/settings";
import {
  normalizeTodayLayout,
  reorderSections,
  sectionOrder,
  showSection,
  type TodayLayout,
} from "../../../shared/today-sections";

describe("the order of sections", () => {
  const known = ["schedule", "due", "habits", "recent"];
  const layout = (order: string[], hidden: string[] = []) => ({
    order,
    hidden,
  });

  it("starts with the order of Copper", () => {
    expect(sectionOrder(layout([]), known)).toEqual(known);
  });

  it("puts a new section after the one it follows, and keeps unknown ones", () => {
    expect(
      sectionOrder(layout(["recent", "later", "schedule"]), known),
    ).toEqual(["recent", "later", "schedule", "due", "habits"]);
    expect(sectionOrder(layout(["due", "recent"]), known)).toEqual([
      "schedule",
      "due",
      "habits",
      "recent",
    ]);
  });

  it("saves a new order around unknown sections, and what is hidden", () => {
    const saved = reorderSections(
      layout(["schedule", "later", "due"], ["later"]),
      known,
      ["recent", "schedule", "due", "habits"],
    );
    expect(saved).toEqual({
      order: ["recent", "later", "schedule", "due", "habits"],
      hidden: ["later"],
    });
    expect(showSection(saved, "due", false).hidden).toEqual(["later", "due"]);
    expect(showSection(saved, "later", true).hidden).toEqual([]);
  });

  it("goes through the session of the Vault, and repairs it", () => {
    expect(normalizeTodayLayout("broken")).toEqual(layout([]));
    const session = normalizeVaultSession({
      todaySections: { order: ["due", 3, "due", "later"], hidden: "x" },
    });
    expect(session.todaySections).toEqual(layout(["due", "later"]));
    const vaultId = "a".repeat(64);
    const send = (value: object) =>
      validateInvocation("save_session", { vaultId, session: value });
    expect(() => send(session)).not.toThrow();
    expect(() =>
      send({ ...session, todaySections: { order: [1], hidden: [] } }),
    ).toThrow();
  });

  it("has one id for each section", () => {
    const ids = TODAY_SECTIONS.map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("Today", () => {
  const onLayout = vi.fn();
  const onReview = vi.fn();
  let notes: object[] = [];
  let issues: object[] = [];
  let projects: object[] = [];
  const onOpenIssue = vi.fn();
  let items: CalendarItem[] = [];
  beforeEach(() => {
    vi.clearAllMocks();
    notes = [];
    issues = [];
    items = [];
    projects = [];
    window.copperDesktop = {
      on: () => () => undefined,
      invoke: async (command: string) =>
        command === "load_review"
          ? { data: { version: 1, notes }, revision: "1" }
          : command === "list_issues"
            ? issues
            : command === "list_projects"
              ? projects
              : { data: null, revision: "0" },
    } as unknown as typeof window.copperDesktop;
  });
  function Page({ first }: { first?: TodayLayout }) {
    const [layout, setLayout] = useState(first);
    const nothing = () => undefined;
    return (
      <TodayPage
        vaultId="v"
        today="2026-12-28"
        items={items}
        recent={[]}
        layout={layout}
        onLayout={(next) => {
          onLayout(next);
          setLayout(next);
        }}
        onOpen={nothing}
        onMove={nothing}
        onFinish={nothing}
        onAdd={nothing}
        onDailyNote={nothing}
        onOpenNote={nothing}
        onReview={onReview}
        onOpenIssue={onOpenIssue}
      />
    );
  }
  const show = (first?: TodayLayout) =>
    render(
      <QueryClientProvider client={new QueryClient()}>
        <TooltipProvider>
          <Page first={first} />
        </TooltipProvider>
      </QueryClientProvider>,
    );
  const titles = () =>
    [...document.querySelectorAll(".copper-today h2")].map(
      (item) => item.textContent,
    );

  it("hides and moves sections with the keyboard", async () => {
    show({ order: ["later"], hidden: [] });
    expect(titles()).toEqual([
      "Schedule",
      "Due",
      "Habits",
      "Next 7 days",
      "Recent notes",
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Customize" }));
    fireEvent.click(await screen.findByRole("checkbox", { name: "Due" }));
    expect(titles()).not.toContain("Due");
    const handle = screen.getByRole("button", { name: "Move Habits" });
    handle.focus();
    for (const _ of [1, 2, 3, 4]) fireEvent.keyDown(handle, { key: "ArrowUp" });
    expect(titles().slice(0, 2)).toEqual(["Habits", "Schedule"]);
    expect(handle).toHaveFocus();
    // At the top there is no further place.
    onLayout.mockClear();
    fireEvent.keyDown(handle, { key: "ArrowUp" });
    expect(onLayout).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("checkbox", { name: "Due" }));
    expect(titles()).toEqual([
      "Habits",
      "Schedule",
      "Due",
      "Next 7 days",
      "Recent notes",
    ]);
    expect(onLayout.mock.lastCall?.[0].order).toContain("later");
  });

  it("shows notes to review only while there are some", async () => {
    show();
    await screen.findByRole("button", { name: "Add a habit…" });
    expect(titles()).not.toContain("To review");
    document.body.replaceChildren();
    notes = [{ path: "a.md", due: "2020-01-01", days: 1 }];
    show();
    fireEvent.click(await screen.findByRole("button", { name: "1 note" }));
    await waitFor(() => expect(onReview).toHaveBeenCalled());
  });

  it("has no section for notes that are due later", async () => {
    notes = [{ path: "a.md", due: "2999-01-01", days: 1 }];
    show();
    await screen.findByRole("button", { name: "Add a habit…" });
    expect(titles()).not.toContain("To review");
  });

  it("shows planned work that no other section shows", async () => {
    issues = [
      {
        id: "A-1",
        title: "Due too",
        status: "todo",
        project: null,
        due: "2026-12-28",
        planned: "2026-12-28",
      },
    ];
    // Issues are off in the calendar, so Due does not have it.
    show();
    const planned = await screen.findByRole("region", { name: "Planned" });
    expect(planned).toHaveTextContent("Due too");
  });

  it("shows planned work, questions and projects that need the user", async () => {
    const issue = (id: string, more: object) => ({
      id,
      title: `Issue ${id}`,
      status: "todo",
      project: null,
      due: null,
      ...more,
    });
    issues = [
      issue("A-1", { planned: "2026-12-28" }),
      issue("A-2", { planned: "2026-12-26" }),
      issue("A-3", { planned: "2026-12-29" }),
      issue("A-4", { planned: "2026-12-28", status: "done" }),
      issue("A-5", { planned: "2026-12-28", due: "2026-12-28" }),
      issue("A-6", {
        planned: "2026-12-28",
        waiting: { kind: "question", text: "Which?", at: "" },
      }),
    ];
    items = [
      {
        kind: "issue",
        key: "A-5",
        title: "Issue A-5",
        start: "2026-12-28",
        end: "2026-12-28",
        issue: { id: "A-5" },
      },
    ] as unknown as CalendarItem[];
    const project = { status: "started", labels: [], review: "every week" };
    projects = [
      { ...project, id: "p1", title: "Garden", reviewed: "2026-12-01" },
      { ...project, id: "p2", title: "Kitchen", reviewed: "2026-12-27" },
    ];
    show();
    await screen.findByRole("region", { name: "Projects to review" });
    const rows = (name: string) =>
      [
        ...screen
          .getByRole("region", { name })
          .querySelectorAll("button > span"),
      ].map((row) => row.textContent);
    expect(rows("Planned")).toEqual(["Issue A-2", "Issue A-1"]);
    expect(rows("Waiting on you")).toEqual(["Issue A-6"]);
    expect(rows("Projects to review")).toEqual(["Garden"]);
    fireEvent.click(screen.getByRole("button", { name: /Issue A-1/ }));
    expect(onOpenIssue).toHaveBeenCalledWith("A-1");
    const run = vi.fn();
    const stop = [
      registerCommand("open-waiting", () => run("waiting")),
      registerCommand("review-projects", () => run("projects")),
    ];
    fireEvent.click(screen.getByRole("button", { name: /Issue A-6/ }));
    fireEvent.click(screen.getByRole("button", { name: /Garden/ }));
    expect(run.mock.calls).toEqual([["waiting"], ["projects"]]);
    for (const end of stop) end();
  });
});

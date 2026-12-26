import {
  deleteCharBackward,
  deleteCharForward,
  undo,
} from "@codemirror/commands";
import { foldable } from "@codemirror/language";
import type { EditorView } from "@codemirror/view";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect, useRef, useState } from "react";
import { describe, expect, it } from "vitest";
import {
  createCopperEditor,
  setCopperEditorReadOnly,
} from "@/features/editor/create-editor";
import {
  findHeading,
  noteHeadings,
} from "@/features/editor/extensions/note-headings";
import {
  boardsOf,
  type EditorBoard,
} from "@/features/editor/extensions/task-boards";
import {
  applyMarkdownFormat,
  toggleLines,
} from "@/features/editor/markdown-format";
import { TaskBoardCard, taskLabel } from "@/features/editor/task-board-card";
import { renderDocument } from "@/reader/render";

const DOC = `Intro

<!-- task-board -->
## To do
- [ ] Tram tour (12 Apr)
- [ ] Buy a jacket

## Done
- [x] Flights
<!-- /task-board -->

After
`;

let view: EditorView;
function Harness({ doc }: { doc: string }) {
  const host = useRef<HTMLDivElement>(null);
  const [boards, setBoards] = useState<readonly EditorBoard[]>([]);
  const [editor, setEditor] = useState<EditorView | null>(null);
  useEffect(() => {
    if (!host.current) return;
    view = createCopperEditor({
      parent: host.current,
      doc,
      onBoards: setBoards,
    });
    setEditor(view);
    setBoards(boardsOf(view.state));
    return () => view.destroy();
  }, [doc]);
  return (
    <>
      <div ref={host} />
      {editor
        ? boards.map((board) => (
            <TaskBoardCard key={board.from} view={editor} board={board} />
          ))
        : null}
    </>
  );
}
const open = (doc = DOC) => {
  render(<Harness doc={doc} />);
  return userEvent.setup();
};
const text = () => view.state.doc.toString();
const column = (name: string) => screen.getByRole("region", { name });

describe("a board in a note", () => {
  it("shows columns and cards and changes the checklist", async () => {
    const user = open();
    expect(within(column("To do")).getByText("Tram tour")).toBeVisible();
    expect(within(column("To do")).getByText("12 Apr")).toBeVisible();
    await user.click(screen.getByRole("checkbox", { name: "Buy a jacket" }));
    expect(text()).toContain("- [x] Buy a jacket");
    await user.click(
      screen.getByRole("button", { name: "Actions for Buy a jacket" }),
    );
    await user.click(
      await screen.findByRole("menuitem", { name: "Move to Done" }),
    );
    expect(text()).toBe(
      DOC.replace("- [ ] Buy a jacket\n", "").replace(
        "- [x] Flights",
        "- [x] Flights\n- [x] Buy a jacket",
      ),
    );
    undo(view);
    undo(view);
    expect(text()).toBe(DOC);
  });

  it("adds several tasks, edits one and cancels with Escape", async () => {
    const user = open();
    await user.click(screen.getByRole("button", { name: "Add task to To do" }));
    await user.keyboard("One{Enter}Two{Enter}{Escape}");
    expect(text()).toContain("- [ ] Buy a jacket\n- [ ] One\n- [ ] Two\n");
    await user.click(
      within(column("To do")).getByRole("button", { name: "One" }),
    );
    await user.keyboard("Changed{Enter}");
    expect(text()).toContain("- [ ] Changed\n- [ ] Two\n");
    const before = text();
    await user.click(
      within(column("To do")).getByRole("button", { name: "Two" }),
    );
    await user.keyboard("No{Escape}");
    expect(text()).toBe(before);
  });

  it("switches to Markdown and back without a change", async () => {
    const user = open();
    expect(noteHeadings(view.state)).toEqual([]);
    await user.click(screen.getByRole("button", { name: "Edit as Markdown" }));
    expect(view.dom.textContent).toContain("Tram tour (12 Apr)");
    expect(noteHeadings(view.state)).toHaveLength(2);
    await user.click(screen.getByRole("button", { name: "Show as board" }));
    expect(column("Done")).toBeVisible();
    expect(text()).toBe(DOC);
  });

  it("says when it hides lines and deletes them only by name", async () => {
    const doc = DOC.replace(
      "-->\n## To do",
      "-->\nAbove\n## To do\nWhy\n",
    ).replace(
      "(12 Apr)\n",
      "(12 Apr)\n  - [ ] Ask about seats\n\n  Phone 555\n",
    );
    const user = open(doc);
    expect(screen.getAllByRole("button", { name: /more line/ })).toHaveLength(
      3,
    );
    expect(
      screen.getByRole("button", { name: /^1 more line above the columns/ }),
    ).toBeVisible();
    // Clearing the text of such a task leaves it as it is.
    await user.click(screen.getByRole("button", { name: /^Tram tour/ }));
    await user.clear(screen.getByRole("textbox", { name: "Task" }));
    await user.keyboard("{Enter}");
    expect(text()).toBe(doc);
    await user.click(screen.getByRole("button", { name: "Actions for To do" }));
    expect(
      await screen.findByRole("menuitem", {
        name: "Delete column with its tasks and 3 more lines",
      }),
    ).toBeVisible();
    await user.keyboard("{Escape}");
    await user.click(
      screen.getByRole("button", { name: "Actions for Tram tour" }),
    );
    await user.click(
      await screen.findByRole("menuitem", {
        name: "Delete task and 2 lines below it",
      }),
    );
    expect(text()).not.toMatch(/Tram|seats|555/);
    undo(view);
    await user.click(
      await screen.findByRole("button", {
        name: /^2 more lines below Tram tour/,
      }),
    );
    expect(view.dom.textContent).toContain("Ask about seats");
    expect(text()).toBe(doc);
  });

  it("keeps text typed right beside it on its own line", () => {
    open();
    const type = (at: number, insert: string) =>
      view.dispatch({
        changes: { from: at, insert },
        selection: { anchor: at + insert.length },
        userEvent: "input.type",
      });
    const board = () => boardsOf(view.state)[0];
    type(board().from, "a");
    expect(text()).toContain("\na\n<!-- task-board -->");
    expect(view.state.selection.main.head).toBe(board().from - 1);
    type(board().to, "b");
    expect(text()).toContain("<!-- /task-board -->\nb\n");
    expect(
      view.state.doc.sliceString(0, view.state.selection.main.head),
    ).toMatch(/b$/);
    expect(boardsOf(view.state)).toHaveLength(1);
  });

  it("stays a board when the text beside it is formatted", () => {
    open();
    const board = () => boardsOf(view.state)[0];
    const inside = board().text;
    view.dispatch({ selection: { anchor: board().from } });
    applyMarkdownFormat(view, "bold");
    expect(text()).toContain("\n**bold text**\n<!-- task-board -->\n");
    view.dispatch({ selection: { anchor: board().to } });
    toggleLines(view, "heading1");
    expect(text()).toContain("\n<!-- /task-board -->\n# \n");
    expect(view.state.sliceDoc(0, view.state.selection.main.head)).toMatch(
      /-->\n# $/,
    );
    view.dispatch({ selection: { anchor: 0, head: view.state.doc.length } });
    applyMarkdownFormat(view, "italic");
    toggleLines(view, "list");
    expect(text()).toContain("- Intro\n");
    expect(text()).toContain("\n- After\n");
    expect(boardsOf(view.state)).toHaveLength(1);
    expect(board().text).toBe(inside);
    view.dispatch({ selection: { anchor: 0, head: view.state.doc.length } });
    toggleLines(view, "list");
    expect(text()).toMatch(/^Intro\n/);
  });

  it("stays a board when a line break beside it is deleted", () => {
    const doc = DOC.replaceAll("\n\n<!--", "\n<!--").replace(
      "-->\n\nAfter",
      "-->\nAfter",
    );
    open(doc);
    view.dispatch({ selection: { anchor: "Intro".length } });
    deleteCharForward(view);
    expect(text()).toBe(doc);
    view.dispatch({ selection: { anchor: doc.indexOf("After") } });
    deleteCharBackward(view);
    expect(text()).toBe(doc);
    // The rest of a deleted selection still goes.
    view.dispatch({ selection: { anchor: 2, head: "Intro\n".length } });
    deleteCharBackward(view);
    expect(text()).toBe(doc.replace("Intro", "In"));
    // A selection that holds the board deletes it.
    view.dispatch({ selection: { anchor: 0, head: text().indexOf("After") } });
    deleteCharBackward(view);
    expect(text()).toBe("After\n");
  });

  it("goes as a whole when its line is deleted", () => {
    open();
    const press = () =>
      view.contentDOM.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "K",
          keyCode: 75,
          ctrlKey: true,
          shiftKey: true,
          bubbles: true,
        }),
      );
    view.dispatch({ selection: { anchor: boardsOf(view.state)[0].to } });
    press();
    expect(text()).toBe("Intro\n\n\nAfter\n");
    undo(view);
    expect(text()).toBe(DOC);
    view.dispatch({ selection: { anchor: 0 } });
    press();
    expect(text()).toBe(DOC.slice("Intro\n".length));
    expect(boardsOf(view.state)).toHaveLength(1);
  });

  it("folds with the section that holds it", () => {
    const section = DOC.replace("Intro", "## Tasks").trimEnd();
    open(`${section}\n\n## Last\n\nEnd\n`);
    const fold = (number: number) => {
      const line = view.state.doc.line(number);
      const range = foldable(view.state, line.from, line.to);
      return range && view.state.sliceDoc(range.from, range.to);
    };
    expect(fold(1)).toBe(section.slice("## Tasks".length));
    // A paragraph beside a board is no section.
    expect(fold(view.state.doc.lines - 1)).toBeNull();
    expect(fold(view.state.doc.lines - 3)).toBe("\n\nEnd");
  });

  it("folds with a section whose heading is underlined", () => {
    const section = DOC.replace("Intro", "Tasks\n---").trimEnd();
    open(`${section}\n\n## Last\n`);
    const { from, to } = view.state.doc.line(1);
    expect(foldable(view.state, from, to)).toEqual({
      from: to,
      to: section.length,
    });
  });

  it("keeps the same board while the note around it changes", () => {
    open();
    const { container } = boardsOf(view.state)[0];
    view.dispatch({ changes: { from: 0, insert: "More\n" } });
    expect(boardsOf(view.state)[0].container).toBe(container);
  });

  it("draws an image and a link beside a board only once", () => {
    open(`${DOC}[[Note]] ![Map](https://a.b/m.png)\n`);
    expect(view.dom.querySelectorAll(".copper-inline-image-load")).toHaveLength(
      1,
    );
  });

  it("can't be changed in a read-only note", async () => {
    const user = open();
    setCopperEditorReadOnly(view, true);
    await user.click(screen.getByRole("checkbox", { name: "Buy a jacket" }));
    expect(text()).toBe(DOC);
  });

  it("reads as headings and tasks in reading mode", () => {
    const { fragment } = renderDocument(DOC);
    expect(fragment.textContent).not.toContain("task-board");
    expect(fragment.querySelectorAll("h2")).toHaveLength(2);
    expect(fragment.querySelectorAll("li")).toHaveLength(3);
  });
});

it("shows a task without its marks", () => {
  expect(taskLabel("**Buy** [[Food|bread]] and [milk](x) (Fri)")).toEqual({
    text: "Buy bread and milk",
    note: "Fri",
  });
  expect(taskLabel("snake_case_name *now*").text).toBe("snake_case_name now");
});

it("resolves a section after a same-named board column even in board source mode", async () => {
  const user = open(`${DOC}\n## Done\nActual section`);
  const from = text().lastIndexOf("## Done");
  expect(findHeading(view.state, "done")?.from).toBe(from);
  await user.click(screen.getByRole("button", { name: "Edit as Markdown" }));
  expect(findHeading(view.state, "done")?.from).toBe(from);
});

import { undo } from "@codemirror/commands";
import { EditorSelection } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { afterEach, describe, expect, it } from "vitest";
import { createCopperEditor } from "@/features/editor/create-editor";
import {
  blockAtLine,
  moveBlockDown,
  moveBlockTo,
  moveBlockUp,
} from "@/features/editor/extensions/block-move";

const views: EditorView[] = [];
afterEach(() => {
  for (const view of views.splice(0)) view.destroy();
  document.body.replaceChildren();
});

/** `|` marks the cursor. */
function editor(source: string, boards = false) {
  const parent = document.createElement("div");
  document.body.append(parent);
  const cursor = source.indexOf("|");
  const view = createCopperEditor({
    parent,
    doc: source.replace("|", ""),
    onBoards: boards ? () => {} : undefined,
  });
  view.dispatch({ selection: EditorSelection.cursor(Math.max(cursor, 0)) });
  views.push(view);
  return view;
}

function text(view: EditorView) {
  const doc = view.state.doc.toString();
  const head = view.state.selection.main.head;
  return `${doc.slice(0, head)}|${doc.slice(head)}`;
}

function press(view: EditorView, key: "ArrowUp" | "ArrowDown") {
  view.contentDOM.dispatchEvent(
    new KeyboardEvent("keydown", { key, altKey: true, bubbles: true }),
  );
}

describe("block moves", () => {
  it("moves a list item with its nested items past the next sibling", () => {
    const view = editor("- o|ne\n  - nested\n- two\n- three\n");
    expect(moveBlockDown(view)).toBe(true);
    expect(text(view)).toBe("- two\n- o|ne\n  - nested\n- three\n");
  });

  it("keeps ordered list numbers in order", () => {
    const view = editor("1. first\n2. sec|ond\n3. third\n");
    moveBlockUp(view);
    expect(text(view)).toBe("1. sec|ond\n2. first\n3. third\n");
  });

  it("keeps nested items nested when a number gains or loses a digit", () => {
    const view = editor(
      "9. ni|ne\n   - a\n\n     more\n10. ten\n    - b\n    c\n",
    );
    moveBlockDown(view);
    expect(text(view)).toBe(
      "9. ten\n   - b\n   c\n10. ni|ne\n    - a\n\n      more\n",
    );
    moveBlockUp(view);
    expect(text(view)).toBe(
      "9. ni|ne\n   - a\n\n     more\n10. ten\n    - b\n    c\n",
    );
  });

  it("moves a nested item only within its own list", () => {
    const view = editor("- a\n  - x\n  - |y\n- b\n");
    moveBlockUp(view);
    expect(text(view)).toBe("- a\n  - |y\n  - x\n- b\n");
    expect(moveBlockUp(view)).toBe(true);
    expect(view.state.doc.toString()).toBe("- a\n  - y\n  - x\n- b\n");
  });

  it("moves a heading section with its content and subsections", () => {
    const view = editor(
      "# Doc\n\n## Alpha\n\nalpha text\n\n## Be|ta\n\nbeta text\n\n### Deep\n\ndeep\n",
    );
    moveBlockUp(view);
    expect(text(view)).toBe(
      "# Doc\n\n## Be|ta\n\nbeta text\n\n### Deep\n\ndeep\n\n## Alpha\n\nalpha text\n",
    );
  });

  it("does not move a section out of its parent", () => {
    const view = editor("# One\n\n## A|\n\n# Two\n\n## B\n");
    expect(moveBlockDown(view)).toBe(true);
    expect(view.state.doc.toString()).toBe("# One\n\n## A\n\n# Two\n\n## B\n");
  });

  it("swaps top-level blocks and keeps blank lines in place", () => {
    const view = editor("para| one\nline two\n\n```js\ncode\n```\n\n> quote\n");
    moveBlockDown(view);
    expect(text(view)).toBe(
      "```js\ncode\n```\n\npara| one\nline two\n\n> quote\n",
    );
  });

  it.each([
    ["Shop|ping:\n- milk\n- eggs\n", "- milk\n- eggs\n\nShop|ping:\n"],
    ["te|xt\n> quote\n", "> quote\n\nte|xt\n"],
    ["# A\nte|xt\n<div>\nx\n</div>\n", "# A\n<div>\nx\n</div>\n\nte|xt\n"],
    // Headings and code need no blank line.
    ["te|xt\n```\ncode\n```\n", "```\ncode\n```\nte|xt\n"],
  ])("keeps blocks apart that had one line break: %j", (before, after) => {
    const view = editor(before);
    moveBlockDown(view);
    expect(text(view)).toBe(after);
    moveBlockUp(view);
    expect(view.state.doc.toString().replace("\n\n", "\n")).toBe(
      before.replace("|", ""),
    );
  });

  it("keeps a moved block apart from what was around it", () => {
    const view = editor("above\n```\ncode\n```\nmo|ved\n# Heading\n");
    moveBlockUp(view);
    expect(text(view)).toBe("above\n\nmo|ved\n```\ncode\n```\n# Heading\n");
  });

  it("keeps an underlined heading apart from the list above it", () => {
    const view = editor("- a\n# One\nTw|o\n===\n");
    moveBlockUp(view);
    expect(text(view)).toBe("- a\n\nTw|o\n===\n# One\n");
  });

  it("never moves a block into the frontmatter", () => {
    const view = editor("---\ntype: a\n---\n\nfir|st\n\nsecond\n");
    expect(moveBlockUp(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(
      "---\ntype: a\n---\n\nfirst\n\nsecond\n",
    );
    expect(blockAtLine(view.state, 2)).toBeNull();
  });

  it("falls back to line moves on blank lines and multi-block selections", () => {
    const view = editor("one\n|\ntwo\n");
    expect(moveBlockDown(view)).toBe(false);
    const multi = editor("- a\n- b\n");
    multi.dispatch({ selection: EditorSelection.range(1, 6) });
    expect(moveBlockDown(multi)).toBe(false);
  });

  it("binds Alt+Up and Alt+Down and undoes in one step", () => {
    const view = editor("- a\n- |b\n");
    press(view, "ArrowUp");
    expect(text(view)).toBe("- |b\n- a\n");
    undo(view);
    expect(text(view)).toBe("- a\n- |b\n");
  });

  it("moves a block to any sibling index for drag and drop", () => {
    const view = editor("- a\n- b\n- c\n- d\n");
    const block = blockAtLine(view.state, 1);
    expect(block).not.toBeNull();
    if (!block) return;
    expect(moveBlockTo(view, block, 3)).toBe(true);
    expect(view.state.doc.toString()).toBe("- b\n- c\n- d\n- a\n");
  });
});

describe("block moves around a task board", () => {
  const BOARD =
    "<!-- task-board -->\n## To do\n\n- [ ] a\n\n## Done\n\n- [x] b\n<!-- /task-board -->";

  it.each([
    ["a paragraph", `Pa|ra\n\n${BOARD}\n\nAfter\n`],
    ["a paragraph right above it", `Pa|ra\n${BOARD}\n\nAfter\n`],
  ])("moves %s below it and back", (_, source) => {
    const view = editor(source, true);
    moveBlockDown(view);
    expect(text(view)).toMatch(/^<!-- task-board -->/);
    expect(text(view)).toContain(`${BOARD}\n\nPa|ra\n`);
    moveBlockUp(view);
    expect(text(view)).toMatch(/^Pa\|ra\n/);
    expect(view.state.doc.toString()).toContain(BOARD);
  });

  it("stays whole next to HTML without a blank line", () => {
    const html = editor(`<det|ails>\nx\n</details>\n${BOARD}\n\nAfter\n`, true);
    moveBlockDown(html);
    expect(text(html)).toBe(`${BOARD}\n\n<det|ails>\nx\n</details>\n\nAfter\n`);
    const above = editor(`T|op\n\n<br>\n${BOARD}\n\nAfter\n`, true);
    moveBlockDown(above);
    expect(text(above)).toBe(`<br>\n\nT|op\n\n${BOARD}\n\nAfter\n`);
    moveBlockDown(above);
    expect(text(above)).toBe(`<br>\n\n${BOARD}\n\nT|op\n\nAfter\n`);
  });

  it("moves with the list item that holds it", () => {
    const nested = BOARD.replace(/^(?=.)/gm, "  ");
    const view = editor(`- o|ne\n\n${nested}\n- two\n`, true);
    moveBlockDown(view);
    expect(text(view)).toBe(`- two\n- o|ne\n\n${nested}\n`);
  });

  it("moves a paragraph above it", () => {
    const view = editor(`Para\n\n${BOARD}\n\nAf|ter\n`, true);
    moveBlockUp(view);
    expect(text(view)).toBe(`Para\n\nAf|ter\n\n${BOARD}\n`);
  });

  it("moves sections past a section that holds it", () => {
    const view = editor(
      `## First\n\nText\n\n${BOARD}\n\n## La|st\n\nEnd\n`,
      true,
    );
    moveBlockUp(view);
    expect(text(view)).toBe(
      `## La|st\n\nEnd\n\n## First\n\nText\n\n${BOARD}\n`,
    );
  });

  it("moves with the section that holds it", () => {
    const view = editor(
      `## First\n\nText\n\n## Ta|sks\n\n${BOARD}\n\n## Last\n`,
      true,
    );
    moveBlockUp(view);
    expect(text(view)).toBe(
      `## Ta|sks\n\n${BOARD}\n\n## First\n\nText\n\n## Last\n`,
    );
  });

  it("moves as a whole when the cursor is beside it", () => {
    const view = editor(`Para\n\n${BOARD}|\n\nAfter\n`, true);
    moveBlockUp(view);
    expect(text(view)).toBe(`${BOARD}|\n\nPara\n\nAfter\n`);
  });

  it("lets several selected blocks pass it", () => {
    const view = editor(`${BOARD}\none\n\ntwo\nlast`, true);
    const from = view.state.doc.toString().indexOf("\none") + 1;
    view.dispatch({ selection: { anchor: from, head: from + 8 } });
    press(view, "ArrowUp");
    expect(view.state.doc.toString()).toBe(`one\n\ntwo\n${BOARD}\nlast`);
    const { main } = view.state.selection;
    expect(view.state.sliceDoc(main.from, main.to)).toBe("one\n\ntwo");
    press(view, "ArrowDown");
    expect(view.state.doc.toString()).toBe(`${BOARD}\none\n\ntwo\nlast`);
  });

  it("moves with the blocks selected around it", () => {
    const view = editor(`top\none\n${BOARD}\ntwo\nlast`, true);
    const end = view.state.doc.toString().indexOf("two") + 3;
    view.dispatch({ selection: { anchor: 4, head: end } });
    press(view, "ArrowUp");
    expect(view.state.doc.toString()).toBe(`one\n${BOARD}\ntwo\ntop\nlast`);
    press(view, "ArrowDown");
    press(view, "ArrowDown");
    expect(view.state.doc.toString()).toBe(`top\nlast\none\n${BOARD}\ntwo`);
  });
});

import { Text } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createCopperEditor,
  setCopperEditorReadOnly,
} from "@/features/editor/create-editor";
import { linkRangeAt } from "@/features/editor/extensions/link-clicks";
import {
  editTableSource,
  findTables,
  reshapeTable,
  tablePlace,
} from "@/features/editor/extensions/tables";
import { renderDocument } from "@/reader/render";
import { calloutHead } from "../../../../shared/callout";
import { tableCells } from "../../../../shared/table-edit";

let view: EditorView | undefined;
afterEach(() => {
  view?.destroy();
  document.body.replaceChildren();
});
function edit(
  doc: string,
  options: Partial<Parameters<typeof createCopperEditor>[0]> = {},
) {
  view = createCopperEditor({ parent: document.body, doc, ...options });
  return view;
}
function clickCell(editor: EditorView, index: number) {
  const cell = editor.dom.querySelectorAll("td")[index];
  if (!cell) throw new Error("No such cell");
  cell.dispatchEvent(
    new MouseEvent("mousedown", { bubbles: true, cancelable: true }),
  );
  return cell;
}
function typeInCell(cell: HTMLElement, text: string) {
  cell.textContent = text;
  cell.dispatchEvent(new InputEvent("input", { bubbles: true }));
}
function press(key: string, options: KeyboardEventInit = {}) {
  document.activeElement?.dispatchEvent(
    new KeyboardEvent("keydown", {
      key,
      bubbles: true,
      cancelable: true,
      ...options,
    }),
  );
}
const place = () => {
  const { row, column } = (document.activeElement as HTMLElement).dataset;
  return [row, column];
};
const TABLE = "| Name | Count |\n| :--- | ---: |\n| **Tea** | 2 |\n| a \\| b |";

describe("tables", () => {
  it("splits rows at pipes that are not escaped", () => {
    expect(tableCells("| a \\| b | c |").map((cell) => cell.text)).toEqual([
      "a | b",
      "c",
    ]);
    expect(tableCells("a | | c").map((cell) => cell.text)).toEqual([
      "a",
      "",
      "c",
    ]);
  });

  it("needs a header with as many cells as its divider", () => {
    const found = (text: string) => findTables(Text.of(text.split("\n")));
    expect(found(TABLE)).toHaveLength(1);
    expect(found("a | b\n---\nc")).toHaveLength(0);
    expect(found("| a | b | c |\n| --- | --- |")).toHaveLength(0);
    expect(found(`${TABLE}\n\nafter | text`)[0]?.to).toBe(TABLE.length);
  });

  it("draws a table away from the cursor and its Markdown at the cursor", () => {
    const editor = edit(`Intro\n\n${TABLE}\n\nEnd`);
    const table = editor.dom.querySelector("table");
    expect(table?.querySelectorAll("th")).toHaveLength(2);
    expect(table?.querySelector("td strong")?.textContent).toBe("Tea");
    // A short row still has every column.
    expect(table?.querySelectorAll("tbody tr:last-child td")).toHaveLength(2);
    expect(table?.querySelectorAll("td")[1]?.style.textAlign).toBe("right");
    editor.dispatch({ selection: { anchor: 10 } });
    expect(editor.dom.querySelector("table")).toBeNull();
    editor.dispatch({ selection: { anchor: 0 } });
    expect(editor.dom.querySelector("table")).not.toBeNull();
    expect(editor.state.doc.toString()).toContain(TABLE);
  });

  it("edits the cell that is clicked and keeps the table drawn", () => {
    const editor = edit(`Intro\n\n${TABLE}`);
    const cell = clickCell(editor, 1);
    expect(document.activeElement).toBe(cell);
    expect(cell.textContent).toBe("2");
    typeInCell(cell, "2 | 3");
    expect(editor.dom.querySelector("table")).not.toBeNull();
    expect(editor.dom.querySelectorAll("td")[1]).toBe(cell);
    expect(editor.state.doc.line(5).text).toBe("| **Tea** | 2 \\| 3 |");
    // The short last row gets the cell that was missing.
    typeInCell(clickCell(editor, 3), "new");
    expect(editor.state.doc.line(6).text).toBe("| a \\| b | new |");
    cell.blur();
    expect(cell.textContent).toBe("2 | 3");
  });

  it("shows Markdown while a cell is edited and draws it after", () => {
    const editor = edit(`Intro\n\n${TABLE}`);
    const cell = clickCell(editor, 0);
    expect(cell.textContent).toBe("**Tea**");
    cell.blur();
    expect(cell.querySelector("strong")?.textContent).toBe("Tea");
    expect(editor.state.doc.toString()).toBe(`Intro\n\n${TABLE}`);
  });

  it("moves with the keyboard, adds a row after the last cell and undoes", () => {
    const editor = edit(`Intro\n\n${TABLE}\n\nEnd`);
    clickCell(editor, 2);
    press("Tab");
    expect(place()).toEqual(["2", "1"]);
    press("Tab");
    expect(place()).toEqual(["3", "0"]);
    expect(editor.state.doc.line(7).text).toBe("|  |  |");
    press("z", { ctrlKey: true });
    expect(editor.state.doc.toString()).toBe(`Intro\n\n${TABLE}\n\nEnd`);
    clickCell(editor, 0);
    press("Tab", { shiftKey: true });
    expect(place()).toEqual(["0", "1"]);
    press("Enter");
    expect(place()).toEqual(["1", "1"]);
    press("Escape");
    expect(
      editor.state.doc.lineAt(editor.state.selection.main.head).number,
    ).toBe(7);
  });

  it("changes the shape as one step and can show the Markdown", () => {
    const editor = edit(`Intro\n\n${TABLE}`);
    const at = () => {
      const found = tablePlace(document.activeElement);
      if (!found) throw new Error("No cell");
      return found;
    };
    clickCell(editor, 1);
    expect(at()).toMatchObject({ row: 1, column: 1, rows: 3, align: "right" });
    reshapeTable(editor, at(), { kind: "align", column: 1, side: "center" });
    expect(editor.state.doc.line(4).text).toBe("| :--- | :---: |");
    expect(place()).toEqual(["1", "1"]);
    press("z", { ctrlKey: true });
    expect(editor.state.doc.line(4).text).toBe("| :--- | ---: |");
    clickCell(editor, 1);
    editTableSource(editor, at());
    expect(editor.dom.querySelector("table")).toBeNull();
    const { head } = editor.state.selection.main;
    expect(editor.state.sliceDoc(head, head + 3)).toBe("2 |");
  });

  it("cannot be changed in a locked note", () => {
    const editor = edit(`Intro\n\n${TABLE}`);
    setCopperEditorReadOnly(editor, true);
    const cell = clickCell(editor, 1);
    expect(document.activeElement).not.toBe(cell);
    expect(cell.hasAttribute("contenteditable")).toBe(false);
  });

  it("opens a link in a cell with the modifier", () => {
    const onOpenLink = vi.fn();
    const editor = edit("Intro\n\n| Note |\n| --- |\n| [[Plan#Goals]] |", {
      onOpenLink,
    });
    editor.dom.querySelector("[data-wiki]")?.dispatchEvent(
      new MouseEvent("mousedown", {
        bubbles: true,
        cancelable: true,
        ctrlKey: true,
      }),
    );
    expect(onOpenLink).toHaveBeenCalledWith({
      kind: "wiki",
      target: "Plan#Goals",
    });
  });

  it("leaves tables in code and properties as text, and HTML as words", () => {
    const editor = edit(
      `Intro\n\n\`\`\`\n${TABLE}\n\`\`\`\n\n| <img src=x onerror=alert(1)> |\n| --- |`,
    );
    expect(editor.dom.querySelectorAll("table")).toHaveLength(1);
    expect(editor.dom.querySelector("table img")).toBeNull();
    expect(editor.dom.querySelector("th")?.textContent).toContain("<img");
  });

  it("goes into a table with the arrow keys", () => {
    const editor = edit(`Intro\n${TABLE}`);
    editor.focus();
    editor.contentDOM.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowDown",
        keyCode: 40,
        bubbles: true,
        cancelable: true,
      }),
    );
    expect(place()).toEqual(["0", "0"]);
    press("ArrowUp");
    expect(document.activeElement).toBe(editor.contentDOM);
    expect(
      editor.state.doc.lineAt(editor.state.selection.main.head).number,
    ).toBe(1);
  });
});

describe("callouts and lists", () => {
  it("reads the type and title", () => {
    expect(calloutHead("[!warning] Wet paint")).toMatchObject({
      tone: "orange",
      title: "Wet paint",
    });
    expect(calloutHead("[!TIP]")?.title).toBe("Tip");
    expect(calloutHead("[!unknown] x")).toBeNull();
    expect(calloutHead("[!constructor] x")).toBeNull();
  });

  it("styles a callout without changing its text", () => {
    const doc = "Intro\n\n> [!note]\n> Body\n\n> Only a quote";
    const editor = edit(doc);
    const lines = editor.dom.querySelectorAll(".cm-copper-callout");
    expect(lines).toHaveLength(2);
    expect(lines[0]?.textContent).toBe("Note");
    expect(lines[1]?.textContent).toBe("Body");
    expect(editor.dom.querySelector(".cm-copper-quote")?.textContent).toBe(
      "Only a quote",
    );
    expect(editor.state.doc.toString()).toBe(doc);
  });

  it("draws the same callout in reading mode", () => {
    const { fragment } = renderDocument(
      "> [!tip] Use **both**\n> Body *text*\n\n> [!danger]\n\n> [!nope] x",
    );
    const quotes = fragment.querySelectorAll("blockquote");
    expect(quotes[0]?.dataset.tone).toBe("green");
    expect(quotes[0]?.querySelector(".callout-title")?.innerHTML).toBe(
      "Use <strong>both</strong>",
    );
    expect(quotes[0]?.textContent).toContain("Body text");
    expect(quotes[1]?.textContent?.trim()).toBe("Danger");
    expect(quotes[2]?.className).toBe("");
  });

  it("draws bullets and hides the dash of a task", () => {
    const editor = edit("Intro\n- One\n- [ ] Two\n---\n```\n- code\n```");
    const lines = [...editor.dom.querySelectorAll(".cm-line")].map(
      (line) => line.textContent,
    );
    expect(lines.slice(1, 4)).toEqual(["• One", " Two", "---"]);
    expect(lines).toContain("- code");
  });
});

describe("link ranges", () => {
  it("covers the whole link", () => {
    const line = "See [[Plan|the plan]] now";
    expect(linkRangeAt(line, 8)).toEqual({
      link: { kind: "wiki", target: "Plan" },
      from: 4,
      to: 21,
    });
    expect(linkRangeAt(line, 1)).toBeNull();
  });
});

it("keeps very large notes as Markdown", () => {
  const editor = edit(`${"x".repeat(1_000_001)}\n${TABLE}`);
  expect(editor.dom.querySelector("table")).toBeNull();
});

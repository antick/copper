import { Text } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createCopperEditor } from "@/features/editor/create-editor";
import { linkRangeAt } from "@/features/editor/extensions/link-clicks";
import { findTables, tableCells } from "@/features/editor/extensions/tables";
import { renderDocument } from "@/reader/render";
import { calloutHead } from "../../../../shared/callout";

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

  it("puts the cursor in the cell that is clicked", () => {
    const editor = edit(`Intro\n\n${TABLE}`);
    editor.dom
      .querySelectorAll("td")[1]
      ?.dispatchEvent(
        new MouseEvent("mousedown", { bubbles: true, cancelable: true }),
      );
    const { head } = editor.state.selection.main;
    expect(editor.state.sliceDoc(head, head + 3)).toBe("2 |");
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
    expect(
      editor.state.doc.lineAt(editor.state.selection.main.head).number,
    ).toBe(2);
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

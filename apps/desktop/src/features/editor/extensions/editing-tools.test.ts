import { CompletionContext } from "@codemirror/autocomplete";
import { foldedRanges } from "@codemirror/language";
import { EditorState } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createCopperEditor } from "@/features/editor/create-editor";
import { emojiCompletions } from "@/features/editor/extensions/emoji-completions";
import { footnoteText } from "@/features/editor/extensions/footnotes";
import {
  editLinkHere,
  linkHere,
  linkSource,
} from "@/features/editor/extensions/link-popup";
import { focusTableCell } from "@/features/editor/extensions/tables";
import { renderDocument } from "@/reader/render";
import { isColorText } from "../../../../shared/color-text";
import { changeTable } from "../../../../shared/table-edit";

let view: EditorView;
const edit = (doc: string, options = {}) => {
  view = createCopperEditor({
    parent: document.body,
    doc,
    onOpenLink: vi.fn(),
    ...options,
  });
  return view;
};
const text = () => view.state.doc.toString();
afterEach(() => view?.destroy());

const TABLE = "| A | B |\n| - | -: |\n| 1 | 2 |\n| 3 | 4 |";

describe("tables", () => {
  it("moves rows and columns and keeps the alignment", () => {
    expect(changeTable(TABLE, { kind: "move-row", from: 2, to: 1 })).toContain(
      "| 3 | 4 |\n| 1 | 2 |",
    );
    expect(changeTable(TABLE, { kind: "move-row", from: 1, to: 0 })).toBeNull();
    const swapped = changeTable(TABLE, { kind: "move-column", from: 1, to: 0 });
    expect(swapped).toMatch(/^\| B \| A \|\n\| -+: \| -+ \|\n\| 2 \| 1 \|/);
  });
  it("fills cells and makes the table larger", () => {
    const next = changeTable(TABLE, {
      kind: "fill",
      row: 2,
      column: 1,
      cells: [
        ["x", "a|b"],
        ["y", "z"],
      ],
    });
    expect(next).toMatch(/\| A \| B \| Column \|/);
    expect(next).toContain("| 3 | x | a\\|b |\n|  | y | z |");
  });

  const frame = () =>
    view.contentDOM.querySelector<HTMLElement>(".cm-copper-table-frame");
  const cell = (row: number, column: number) =>
    frame()?.querySelector<HTMLElement>(
      `[data-row="${row}"][data-column="${column}"]`,
    );
  const key = (target: Element | null | undefined, name: string, init = {}) =>
    target?.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: name,
        bubbles: true,
        cancelable: true,
        ...init,
      }),
    );
  let handled = false;
  const clipboard = (type: string, data: Record<string, string> = {}) => {
    const event = new Event(type, { bubbles: true, cancelable: true });
    const store = new Map(Object.entries(data));
    Object.defineProperty(event, "clipboardData", {
      value: {
        getData: (name: string) => store.get(name) ?? "",
        setData: (name: string, value: string) => store.set(name, value),
        types: [],
        files: [],
      },
    });
    document.activeElement?.dispatchEvent(event);
    handled = event.defaultPrevented;
    return store;
  };

  it("selects cells with Shift and copies, clears and pastes them", () => {
    edit(`${TABLE}\n\nafter`);
    view.dispatch({ selection: { anchor: text().length } });
    focusTableCell(view, 0, 1, 0);
    key(cell(1, 0), "ArrowDown", { shiftKey: true });
    key(frame(), "ArrowRight", { shiftKey: true });
    expect(frame()?.querySelectorAll("[data-chosen]")).toHaveLength(4);
    const copied = clipboard("copy");
    expect(copied.get("text/plain")).toBe("1\t2\n3\t4");
    expect(copied.get("text/html")).toContain("<td>4</td>");
    key(frame(), "Delete");
    expect(text()).toContain("|  |  |\n|  |  |");
    clipboard("paste", { "text/plain": "5\t6\n7\t8\n9\t0\n" });
    expect(text()).toContain("| 5 | 6 |\n| 7 | 8 |\n| 9 | 0 |");
    expect(text()).toContain("after");
  });
  const rows = "| A | B |\n| - | -: |\n| 1 | 2 |\n| 3 | 4 |\n| 5 | 6 |\n\nend";
  const paste = (data: Record<string, string>) => {
    edit(rows);
    view.dispatch({ selection: { anchor: text().length } });
    focusTableCell(view, 0, 1, 1);
    clipboard("paste", data);
  };
  it.each([
    ["two lines", { "text/plain": "One.\nTwo." }],
    ["two paragraphs", { "text/plain": "One.\n\nTwo." }],
    ["code with tabs", { "text/plain": "\tone\n\ttwo" }],
    [
      "formatted text",
      { "text/plain": "One.\nTwo.", "text/html": "<p>One.</p><p>Two.</p>" },
    ],
    [
      "text with a table in it",
      {
        "text/plain": "See\n1\n2",
        "text/html": "<p>See</p><table><tr><td>1<tr><td>2</table>",
      },
    ],
  ])("leaves the other cells alone when %s go into a cell", (_, data) => {
    paste(data);
    // The browser puts the text at the cursor.
    expect(handled).toBe(false);
    expect(text()).toBe(rows);
  });
  it.each([
    [
      "a column of a spreadsheet",
      {
        "text/plain": "7\n8",
        "text/html":
          "<style>td { color: red }</style><table><tr><td>7<tr><td>8</table>",
      },
      /\| 1 \| 7 \|\n\| 3 \| 8 \|\n\| 5 \| 6 \|/,
    ],
    [
      "text with tabs",
      { "text/plain": "7\tx\n8\ty\n" },
      /\| 1 \| 7 \| x \|\n\| 3 \| 8 \| y \|/,
    ],
  ])("puts %s into the cells from the cursor on", (_, data, wanted) => {
    paste(data);
    expect(handled).toBe(true);
    expect(text()).toMatch(wanted);
  });
  it("puts lines into cells that are selected", () => {
    edit(rows);
    view.dispatch({ selection: { anchor: text().length } });
    focusTableCell(view, 0, 1, 0);
    key(cell(1, 0), "ArrowDown", { shiftKey: true });
    clipboard("paste", { "text/plain": "7\n8" });
    expect(text()).toContain("| 7 | 2 |\n| 8 | 4 |\n| 5 | 6 |");
  });
  it("moves a row with Alt and an arrow, and the cursor with it", () => {
    edit(`${TABLE}\n\nafter`);
    view.dispatch({ selection: { anchor: text().length } });
    focusTableCell(view, 0, 1, 1);
    key(cell(1, 1), "ArrowDown", { altKey: true });
    expect(text()).toContain("| 3 | 4 |\n| 1 | 2 |");
    expect(document.activeElement).toBe(cell(2, 1));
  });
});

describe("links", () => {
  it("reads and writes the kinds of links", () => {
    const at = (doc: string, position: number) =>
      linkHere(edit(doc).state, position);
    expect(at("see [a b](<x y.md>) now", 6)).toMatchObject({
      text: "a b",
      target: "x y.md",
      from: 4,
    });
    view.destroy();
    expect(at("[[Note#Part|words]]", 4)).toMatchObject({
      text: "words",
      target: "Note#Part",
    });
    view.destroy();
    expect(at("```\n[[Note]]\n```", 6)).toBeNull();
    expect(linkSource("wiki", "", "Note")).toBe("[[Note]]");
    expect(linkSource("wiki", "x", "https://a.b")).toBe("[x](https://a.b)");
    expect(linkSource("url", "", "https://a.b")).toBe("https://a.b");
    expect(linkSource("url", "x", "https://a.b/(c)")).toBe(
      "[x](<https://a.b/(c)>)",
    );
    expect(linkSource("path", "x", "a b.md")).toBe("[x](a%20b.md)");
  });
  it("changes a link in the popup and removes it", async () => {
    edit("go [there](https://a.b) now");
    view.dispatch({ selection: { anchor: 6 } });
    editLinkHere(view);
    const popup = () => document.querySelector(".cm-copper-link-popup");
    await vi.waitFor(() => expect(popup()?.querySelector("form")).toBeTruthy());
    const [, address] = popup()?.querySelectorAll("input") ?? [];
    address.value = "https://c.d";
    popup()
      ?.querySelector("form")
      ?.dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
    expect(text()).toBe("go [there](https://c.d) now");
    view.dispatch({ selection: { anchor: 6 }, userEvent: "select.pointer" });
    await vi.waitFor(() => expect(popup()).toBeTruthy());
    [...(popup()?.querySelectorAll("button") ?? [])]
      .find((button) => button.textContent === "Remove")
      ?.click();
    expect(text()).toBe("go there now");
  });
  it("knows a picture that is a link, and keeps it without the link", async () => {
    const badge = '[![pic](p.png "Pic") now](https://a.b "Home")';
    edit(`${badge} and [x](y.md)`);
    for (const position of [4, 12, badge.length - 3])
      expect(linkHere(view.state, position)).toMatchObject({
        from: 0,
        to: badge.length,
        text: '![pic](p.png "Pic") now',
        target: "https://a.b",
        title: ' "Home"',
      });
    expect(linkHere(view.state, text().length - 4)?.target).toBe("y.md");
    view.dispatch({ selection: { anchor: 4 }, userEvent: "select.pointer" });
    const buttons = () =>
      document.querySelectorAll<HTMLButtonElement>(
        ".cm-copper-link-popup button",
      );
    await vi.waitFor(() => expect(buttons().length).toBeGreaterThan(0));
    [...buttons()].find(({ textContent }) => textContent === "Remove")?.click();
    expect(text()).toBe('![pic](p.png "Pic") now and [x](y.md)');
    view.destroy();
    edit("![pic](p.png)");
    expect(linkHere(view.state, 4)).toBeNull();
  });
  /** Gives the link at a place other words in the popup. */
  async function rename(position: number, words: string) {
    view.dispatch({ selection: { anchor: position } });
    editLinkHere(view);
    const form = () =>
      document.querySelector<HTMLFormElement>(".cm-copper-link-popup form");
    await vi.waitFor(() => expect(form()).toBeTruthy());
    const [field] = form()?.querySelectorAll("input") ?? [];
    field.value = words;
    form()?.dispatchEvent(
      new Event("submit", { cancelable: true, bubbles: true }),
    );
  }
  it("keeps the title of a link", async () => {
    edit('[Site](https://a.org/x "Home") [Plan](Plan.md "The plan")');
    await rename(3, "New");
    await rename(text().indexOf("Plan]"), "Mine");
    expect(text()).toBe(
      '[New](https://a.org/x "Home") [Mine](Plan.md "The plan")',
    );
  });
  it("keeps the cells of a table around a changed link", async () => {
    const table = "| a | b |\n| - | - |\n| [[Plan\\|Mine]] | two |\n";
    edit(`${table}\n[[Plan|Mine]]\n`);
    await rename(text().indexOf("Plan"), "New");
    await rename(text().lastIndexOf("Plan"), "Other");
    expect(text()).toBe(`${table.replace("Mine", "New")}\n[[Plan|Other]]\n`);
  });
  const pasteOver = (doc: string, words: string) => {
    edit(doc);
    const from = doc.indexOf(words);
    view.dispatch({ selection: { anchor: from, head: from + words.length } });
    const event = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(event, "clipboardData", {
      value: {
        getData: (type: string) =>
          type === "text/plain" ? "https://a.b/c" : "",
        files: [],
        types: [],
      },
    });
    view.contentDOM.dispatchEvent(event);
    return event.defaultPrevented;
  };
  it.each([
    ["read this now", "this"],
    ["it costs $5 or $6 here", "or"],
    ["see [[Plan]] and this", "this"],
    ["read <b>this</b> now", "<b>this</b>"],
  ])(
    "makes a link when an address is pasted over words of %s",
    (doc, words) => {
      expect(pasteOver(doc, words)).toBe(true);
      expect(text()).toBe(doc.replace(words, `[${words}](https://a.b/c)`));
    },
  );
  it.each([
    ["see [docs](old/page.md) x", "old/page.md"],
    ["see [some docs](old.md) x", "docs"],
    ["![map](map.png)", "map.png"],
    ["see [[Note]] x", "Note"],
    ["[ref]: www.old.com", "www.old.com"],
    ["see <https://a.org/x> now", "a.org/x"],
    ["see https://a.org/path now", "path"],
    ["see https://a.org/path now", "https://a.org/path"],
    ["a $x+y$ b", "x+y"],
    ["a $$x+y$$ b", "x+y"],
    ["$$\nx+y\n$$", "x+y"],
    ['<a href="old.md">x</a>', "old.md"],
  ])("leaves %s whole when an address is pasted inside", (doc, words) => {
    // The editor's own paste then puts the address in as it is.
    pasteOver(doc, words);
    expect(text()).not.toContain(`[${words}](`);
  });
});

it("closes callouts that ask for it, in the editor and the reader", async () => {
  edit("> [!note]- Closed\n> hidden\n\n> [!tip]+ Open\n> shown\n");
  view.dispatch({ selection: { anchor: text().length } });
  await new Promise((done) => setTimeout(done, 5));
  const folded: number[] = [];
  foldedRanges(view.state).between(0, text().length, (from) => {
    folded.push(view.state.doc.lineAt(from).number);
  });
  expect(folded).toEqual([1]);
  const { fragment } = renderDocument(text(), { dropCap: false });
  const details = [...fragment.querySelectorAll("details")];
  expect(details.map(({ open }) => open)).toEqual([false, true]);
  expect(details[0].querySelector("summary")?.textContent).toBe("Closed");
  expect(details[0].textContent).toContain("hidden");
});

it("leaves the example of a callout in a code block open", async () => {
  edit("```md\n> [!note]- Title\n> Body\n```\n\nEnd");
  await new Promise((done) => setTimeout(done, 5));
  expect(foldedRanges(view.state).size).toBe(0);
});

it("knows colors, footnotes and emoji", async () => {
  expect(["#fff", "#8c4a2f", "rgb(1 2 3 / 50%)"].every(isColorText)).toBe(true);
  expect(["#ggg", "#12345", "red", "rgb(1"].some(isColorText)).toBe(false);
  const { doc } = EditorState.create({
    doc: "a[^1]\n\n[^1]: One **two**\n    three\nfour",
  });
  expect(footnoteText(doc, "1")).toBe("One **two**\nthree");
  expect(footnoteText(doc, "2")).toBeNull();
  const complete = (before: string) =>
    emojiCompletions(
      new CompletionContext(edit(before).state, before.length, false),
    );
  const found = await complete("we :rock");
  expect(found?.from).toBe(3);
  expect(found?.options.some(({ apply }) => apply === "🚀")).toBe(true);
  view.destroy();
  expect(await complete("at 10:30")).toBeNull();
  view.destroy();
  expect(await complete("due:: to")).toBeNull();
});

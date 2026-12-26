import {
  acceptCompletion,
  CompletionContext,
  currentCompletions,
  startCompletion,
} from "@codemirror/autocomplete";
import type { EditorView } from "@codemirror/view";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  type CreateCopperEditorOptions,
  createCopperEditor,
  setCopperEditorQuiet,
} from "@/features/editor/create-editor";
import {
  linkCompletions,
  suggestedLink,
} from "@/features/editor/extensions/link-completions";
import {
  findHeading,
  noteHeadings,
} from "@/features/editor/extensions/note-headings";
import { sentenceAt } from "@/features/editor/extensions/quiet-writing";
import {
  endRewrite,
  type Rewrite,
  rewriteOf,
  startRewrite,
} from "@/features/editor/extensions/rewrite";
import { insertTemplate } from "@/features/editor/extensions/slash-menu";
import { turnLinesInto } from "@/features/editor/markdown-format";

const views: EditorView[] = [];
function editor(doc: string, options: Partial<CreateCopperEditorOptions> = {}) {
  const parent = document.createElement("div");
  document.body.append(parent);
  const view = createCopperEditor({ parent, doc, ...options });
  views.push(view);
  return view;
}
afterEach(() => {
  for (const view of views.splice(0)) {
    view.dom.parentElement?.remove();
    view.destroy();
  }
});

describe("link suggestions", () => {
  const suggestion = {
    path: "Trips/Food.md",
    title: "Food",
    link: "Food",
  };
  const complete = (doc: string, suggest = vi.fn(async () => [suggestion])) => {
    const view = editor(doc);
    return linkCompletions(
      suggest,
      "Me.md",
    )(new CompletionContext(view.state, doc.length, false));
  };
  it("asks for what follows the brackets", async () => {
    const suggest = vi.fn(async () => [suggestion]);
    const result = await complete("See [[fo", suggest);
    expect(suggest).toHaveBeenCalledWith("fo");
    expect(result?.from).toBe(4);
    expect(result?.options[0]).toMatchObject({
      label: "Food",
      detail: "Trips",
    });
  });
  it("stays out of code and link text", async () => {
    expect(await complete("```\n[[fo")).toBeNull();
    expect(await complete("`[[fo")).toBeNull();
    expect(await complete("[[Food|fo")).toBeNull();
  });
  it("replaces brackets that are already closed", async () => {
    const view = editor("See [[fo]]", {
      completions: { path: "Me.md", suggestLinks: async () => [suggestion] },
    });
    view.dispatch({ selection: { anchor: 8 } });
    startCompletion(view);
    await vi.waitFor(() =>
      expect(currentCompletions(view.state)).toHaveLength(1),
    );
    // A completion can't be accepted right after it opens.
    await vi.waitFor(() => expect(acceptCompletion(view)).toBe(true));
    expect(view.state.doc.toString()).toBe("See [[Food]]");
  });
  it("writes link text for other names and Markdown for odd ones", () => {
    expect(suggestedLink({ ...suggestion, alias: "Eat" }, "Me.md")).toBe(
      "[[Food|Eat]]",
    );
    expect(
      suggestedLink(
        { path: "Trips/A [b].md", title: "A [b]", link: null },
        "Trips/Me.md",
      ),
    ).toBe("[A b](A%20%5Bb%5D.md)");
  });
});

describe("templates", () => {
  const template = "---\ntype: trip\n---\n\n# Plan\n\ntext\n";
  it("fills an empty note with everything", () => {
    const view = editor("/tr");
    insertTemplate(view, template, 0, 3);
    expect(view.state.doc.toString()).toBe(template);
  });
  it("leaves properties out of a note with text", () => {
    const view = editor("Hello\n\n/tr\n\nBye");
    insertTemplate(view, template, 7, 10);
    expect(view.state.doc.toString()).toBe("Hello\n\n# Plan\n\ntext\n\nBye");
  });
});

describe("headings", () => {
  it.each([
    "## $Budget$",
    "## Budget:rocket:",
    "> ## Budget\n> Previous estimate",
    "Budget\n======",
  ])("counts %s before the next section", (first) => {
    const source = `${first}\n\n## Budget\nCurrent estimate`;
    const { state } = editor(source);
    expect(findHeading(state, "budget-1")?.from).toBe(
      source.lastIndexOf("## Budget"),
    );
  });
  it("counts multiline Setext headings using the rendered line break", () => {
    const { state } = editor("Annual\nBudget\n======\n\n## Annual Budget");
    expect(findHeading(state, "annual-budget-1")?.from).toBe(
      state.doc.line(5).from,
    );
  });
  it("uses definitions from this note when numbering heading links", () => {
    const source = "## [Budget][price]\n## Budget";
    const { state } = editor(`${source}\n\n[PRICE]: prices.md`);
    expect(findHeading(state, "budget")?.from).toBe(0);
    expect(findHeading(state, "budget-1")?.from).toBe(state.doc.line(2).from);
    expect(findHeading(editor(source).state, "budget")?.text).toBe("Budget");
  });
  it("numbers visible headings across different Markdown styles", () => {
    const { state } = editor("## _Budget_\n## [Budget](prices.md)\n## Budget");
    for (const [i, name] of ["budget", "budget-1", "budget-2"].entries())
      expect(findHeading(state, name)?.from).toBe(state.doc.line(i + 1).from);
  });
  it("prefers a generated duplicate ID over a later exact heading name", () => {
    const { state } = editor("## Budget\n## Budget\n## budget-1");
    expect(findHeading(state, "budget-1")?.from).toBe(state.doc.line(2).from);
    expect(findHeading(state, "budget-1-1")?.from).toBe(state.doc.line(3).from);
  });
  const doc =
    "---\n# no: x\n---\n# One\n```\n# code\n```\n## Two *b* ##\n#tag\n";
  it("skips code, properties and tags", () => {
    expect(
      noteHeadings(editor(doc).state).map(({ level, text }) => [level, text]),
    ).toEqual([
      [1, "One"],
      [2, "Two *b*"],
    ]);
  });
  it("finds a heading by the name in a link", () => {
    expect(findHeading(editor(doc).state, "two b")?.text).toBe("Two *b*");
    expect(findHeading(editor(doc).state, "two-b")?.text).toBe("Two *b*");
  });
});

describe("quiet writing", () => {
  it("finds the sentence around the cursor", () => {
    const text = "One here. Two is here. Three.";
    const at = (column: number) => {
      const { from, to } = sentenceAt(text, column);
      return text.slice(from, to).trim();
    };
    expect(at(0)).toBe("One here.");
    expect(at(9)).toBe("One here.");
    expect(at(14)).toBe("Two is here.");
    expect(at(text.length)).toBe("Three.");
  });
  it("fades the rest and stops when turned off", () => {
    const view = editor("First line.\n\nOne here. Two here.");
    setCopperEditorQuiet(view, "sentence");
    view.dispatch({ selection: { anchor: 16 } });
    const dimmed = () =>
      [...view.dom.querySelectorAll(".cm-copper-dim")].map(
        (node) => node.textContent,
      );
    expect(dimmed()).toEqual(["First line.", "Two here."]);
    setCopperEditorQuiet(view, null);
    expect(dimmed()).toEqual([]);
  });
});

describe("rewriting a selection", () => {
  const start = () => {
    const changes: (Rewrite | null)[] = [];
    const saved = vi.fn();
    const view = editor("Keep this. Change  me  now.", {
      onRewrite: (rewrite) => changes.push(rewrite),
      onDocChanged: saved,
    });
    view.dispatch({ selection: { anchor: 10, head: 23 } });
    expect(startRewrite(view)).toBe(true);
    return { view, changes, saved };
  };
  it("changes nothing until the new text is accepted, then can be undone", () => {
    const { view, changes, saved } = start();
    expect(rewriteOf(view)?.original).toBe("Change  me");
    expect(saved).not.toHaveBeenCalled();
    endRewrite(view, "Swap me");
    expect(view.state.doc.toString()).toBe("Keep this. Swap me  now.");
    expect(saved).toHaveBeenCalledOnce();
    expect(changes.at(-1)).toBeNull();
  });
  it("discards without a change", () => {
    const { view, saved } = start();
    endRewrite(view);
    expect(saved).not.toHaveBeenCalled();
    expect(rewriteOf(view)).toBeNull();
  });
  it("follows edits around the passage and closes for edits in it", () => {
    const { view } = start();
    view.dispatch({ changes: { from: 0, insert: "Yes. " } });
    expect(rewriteOf(view)?.from).toBe(16);
    view.dispatch({ changes: { from: 18, insert: "x" } });
    expect(rewriteOf(view)).toBeNull();
  });
  it("needs a selection", () => {
    expect(startRewrite(editor("text", { onRewrite: vi.fn() }))).toBe(false);
  });
});

it("turns lines into another kind and replaces the old mark", () => {
  const view = editor("- [ ] One\n\n  2. Two\nThree");
  view.dispatch({ selection: { anchor: 0, head: view.state.doc.length } });
  turnLinesInto(view, "ordered");
  expect(view.state.doc.toString()).toBe("1. One\n\n  2. Two\n3. Three");
  view.dispatch({ selection: { anchor: 0 } });
  turnLinesInto(view, "heading2");
  expect(view.state.doc.line(1).text).toBe("## One");
  turnLinesInto(view, "text");
  expect(view.state.doc.line(1).text).toBe("One");
});

it("resolves visible names before raw duplicate headings", () => {
  const { state } = editor(
    "## [Budget](prices.md)\nFirst\n\n## Budget\nSecond",
  );
  for (const name of ["Budget", "BUDGET", "[Budget](prices.md)"])
    expect(findHeading(state, name)?.from).toBe(0);
  expect(findHeading(state, "budget-1")?.from).toBe(state.doc.line(4).from);
});
it("keeps a display equation and divider out of the outline", () => {
  const { state } = editor("## Rates\n\n$$x$$\n---\n\n## x");
  expect(noteHeadings(state).map((h) => h.id)).toEqual(["rates", "x"]);
  expect(findHeading(state, "x")?.from).toBe(state.doc.line(6).from);
});

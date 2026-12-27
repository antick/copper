import {
  deleteCharBackward,
  deleteCharForward,
  deleteGroupBackward,
} from "@codemirror/commands";
import { foldedRanges } from "@codemirror/language";
import type { EditorView } from "@codemirror/view";
import { afterEach, describe, expect, it } from "vitest";
import { plainText } from "@/features/editor/copy-as";
import { createCopperEditor } from "@/features/editor/create-editor";
import {
  focusRange,
  narrowToSelection,
  showWholeNote,
  zoomIn,
} from "@/features/editor/extensions/focus-range";
import {
  foldHere,
  foldToLevel,
  moveFolds,
} from "@/features/editor/extensions/lasting-folds";
import { chosenPart } from "@/features/editor/section-moves";
import {
  changeCase,
  clearFormatting,
  deleteBlock,
  deleteSentence,
  duplicateBlock,
  growSelection,
  inCase,
  moveBySentence,
  plainWords,
} from "@/features/editor/text-commands";
import { clipboardHtml } from "@/reader/clipboard-html";

let view: EditorView;
/** `|` marks the cursor, or both ends of a selection. */
function edit(marked: string, options = {}) {
  const from = marked.indexOf("|");
  const to = marked.lastIndexOf("|");
  const doc = marked.replaceAll("|", "");
  view = createCopperEditor({ parent: document.body, doc, ...options });
  if (from >= 0)
    view.dispatch({
      selection: { anchor: from, head: to > from ? to - 1 : from },
    });
  return view;
}
function shown() {
  const { from, to } = view.state.selection.main;
  const text = view.state.doc.toString();
  return from === to
    ? `${text.slice(0, from)}|${text.slice(from)}`
    : `${text.slice(0, from)}|${text.slice(from, to)}|${text.slice(to)}`;
}
const press = (key: string, init: KeyboardEventInit = {}) =>
  view.contentDOM.dispatchEvent(
    new KeyboardEvent("keydown", {
      key,
      bubbles: true,
      cancelable: true,
      ...init,
    }),
  );
afterEach(() => {
  view?.destroy();
  localStorage.clear();
});

/** Selects all of a note that has `|` in its text. */
function editAll(doc: string) {
  edit("");
  view.dispatch({
    changes: { from: 0, insert: doc },
    selection: { anchor: 0, head: doc.length },
  });
}

describe("words and formats", () => {
  it("takes marks and links away and keeps the words", () => {
    expect(
      plainWords(
        "**Bo*l*d** ~~x~~ ==y== `z` [a](https://b.c/(d)) [[N|m]] [[P]]",
      ),
    ).toBe("Bold x y z a m P");
    expect(plainWords("2*3*4 and snake_case_name, <u>u</u>")).toBe(
      "2*3*4 and snake_case_name, u",
    );
    edit("## **Big** |plan|");
    view.dispatch({ selection: { anchor: 3 } });
    clearFormatting(view);
    expect(view.state.doc.toString()).toBe("Big plan");
  });
  it("changes letter case also in other languages", () => {
    expect(inCase("the lord of the rings", "title")).toBe(
      "The Lord of the Rings",
    );
    expect(inCase("ÉCOLE. ça VA?", "sentence")).toBe("École. Ça va?");
    edit("one |two| three");
    press("F3", { shiftKey: true });
    expect(shown()).toBe("one |Two| three");
    press("F3", { shiftKey: true });
    expect(shown()).toBe("one |TWO| three");
    press("F3", { shiftKey: true });
    expect(shown()).toBe("one |two| three");
  });
  it("keeps pictures, embeds, formulas and code when it clears formats", () => {
    const kept =
      '![](a.png) ![[b.png|300]] ![**x**](c_d_.png "t") $a*b*c$ $$x**2**$$';
    editAll(`**Big** ${kept} [[Plan]]\n\n\`\`\`\n**x**\n\`\`\`\n_end_`);
    clearFormatting(view);
    expect(view.state.doc.toString()).toBe(
      `Big ${kept} Plan\n\n\`\`\`\n**x**\n\`\`\`\nend`,
    );
  });
  it("changes the letters of words but not of addresses and code", () => {
    const text = (a: string, b: string, c: string) =>
      `---\nTag: Ab\n---\n${a} [${b}](https://a.org/Path?Id=Ab "Ti") [[My Note|${b}]] [[My Note]] ![${c}](Img/A.png) \`Code\` <Br> www.A.org/B $Ab$ ${a}[^Ab]\n\n[Ref]: Docs/A.md\n\n${c} ^Id-1`;
    for (const [kind, [a, b, c]] of [
      ["upper", ["SEE", "DOCS", "MAP"]],
      ["lower", ["see", "docs", "map"]],
    ] as const) {
      editAll(text("See", "Docs", "Map"));
      changeCase(kind)(view);
      expect(view.state.doc.toString()).toBe(text(a, b, c));
      view.destroy();
    }
    // A selection that ends inside an address, and an address alone.
    edit("|See [Docs](Img/|A.md)");
    changeCase("upper")(view);
    expect(view.state.doc.toString()).toBe("SEE [DOCS](Img/A.md)");
    view.destroy();
    edit("|[^Ab]: word|");
    changeCase("upper")(view);
    expect(view.state.doc.toString()).toBe("[^Ab]: WORD");
    view.destroy();
    edit("`|Code|`");
    changeCase("upper")(view);
    expect(view.state.doc.toString()).toBe("`CODE`");
  });
  it("highlights with a key and takes it away again", () => {
    edit("a |word| here");
    press("H", { ctrlKey: true, shiftKey: true, keyCode: 72 });
    expect(shown()).toBe("a ==|word|== here");
    press("H", { ctrlKey: true, shiftKey: true, keyCode: 72 });
    expect(shown()).toBe("a |word| here");
  });
});

describe("sentences and blocks", () => {
  it("moves by sentence, over lines and into the next paragraph", () => {
    edit("|One is here. Two\ngoes on. Three.\n\nFour.");
    const next = moveBySentence(1);
    next(view);
    expect(shown()).toContain("One is here.| Two");
    next(view);
    expect(shown()).toContain("goes on.| Three");
    next(view);
    next(view);
    expect(shown()).toContain("\n\n|Four.");
    moveBySentence(-1)(view);
    expect(shown()).toContain("|Three.");
  });
  it("deletes a sentence with the space after it", () => {
    edit("One. T|wo. Three.");
    deleteSentence(view);
    expect(shown()).toBe("One. |Three.");
  });
  it.each([
    ["- buy mi|lk\n- call Ann", "- |\n- call Ann"],
    ["# Title\nFirst o|ne. Second.", "# Title\n|Second."],
    ["# Ti|tle\nFirst one.", "# |\nFirst one."],
    [
      "1. Fi|rst. More.\n   Still more.\n2. Two.",
      "1. |More.\n   Still more.\n2. Two.",
    ],
    ["Text ab|ove\n- item", "|\n- item"],
    ["> quo|ted\nplain", "> |\nplain"],
    ["```\nco|de\nmore\n```", "```\n|\nmore\n```"],
    ["> [!note] Read me\n> Fi|rst. Second.", "> [!note] Read me\n> |Second."],
    ["> [!tip]- Ti|tle\n> Body.", "> [!tip]- |\n> Body."],
    ["[^1]: Fi|rst. Second.\n[^2]: Other.", "[^1]: |Second.\n[^2]: Other."],
    ["Bo|ld. After. ^id1", "|After. ^id1"],
    ["On|ly ^id1", "|^id1"],
    ["**Bo|ld.** After.", "|After."],
    ["**One.** *Tw|o.* Three.", "**One.** |Three."],
    ["**O|ne. Two.** End.", "**|Two.** End."],
    ["**One. Tw|o.** End.", "**One. |** End."],
    ["Fi|rst.[^1] Second.", "|Second."],
    ["Se|e `a. B` and $a. B$ [l](u.md). End.", "|End."],
  ])("deletes only the sentence in %j", (before, after) => {
    edit(before);
    deleteSentence(view);
    expect(shown()).toBe(after);
  });
  it("deletes the sentence of one cell", () => {
    const table = "| a | b |\n| - | - |\n| One. Two | c |";
    editAll(table);
    view.dispatch({ selection: { anchor: table.indexOf("ne") } });
    deleteSentence(view);
    expect(view.state.doc.toString()).toBe(table.replace("One. ", ""));
  });
  it("goes from item to item", () => {
    edit("# |A\n- b\n- [ ] c");
    const steps = [1, 1, 1, 1, 1, -1, -1, -1].map((step) => {
      moveBySentence(step as 1 | -1)(view);
      return shown();
    });
    expect(steps).toEqual([
      "# A|\n- b\n- [ ] c",
      "# A\n- |b\n- [ ] c",
      "# A\n- b|\n- [ ] c",
      "# A\n- b\n- [ ] |c",
      "# A\n- b\n- [ ] c|",
      "# A\n- b\n- [ ] |c",
      "# A\n- |b\n- [ ] c",
      "# |A\n- b\n- [ ] c",
    ]);
  });
  it("selects more with each press", () => {
    edit("# A\n\nOne. T|wo.\n\n- x");
    growSelection(view);
    expect(shown()).toBe("# A\n\nOne. |Two.|\n\n- x");
    growSelection(view);
    expect(shown()).toBe("# A\n\n|One. Two.|\n\n- x");
    growSelection(view);
    expect(shown()).toBe("|# A\n\nOne. Two.\n\n- x|");
    expect(growSelection(view)).toBe(false);
  });
  it("duplicates and deletes blocks and list items", () => {
    edit("One.\n\nT|wo.");
    duplicateBlock(view);
    expect(shown()).toBe("One.\n\nTwo.\n\nT|wo.");
    deleteBlock(view);
    expect(view.state.doc.toString()).toBe("One.\n\nTwo.");
    view.destroy();
    edit("- a|\n  - b\n- c");
    duplicateBlock(view);
    expect(view.state.doc.toString()).toBe("- a\n  - b\n- a\n  - b\n- c");
  });
  it("keeps the text below apart when the last item of a list goes", () => {
    const left = (doc: string) => {
      edit(doc);
      deleteBlock(view);
      const now = view.state.doc.toString();
      view.destroy();
      return now;
    };
    expect(left("- x\n- a|\n\nPara")).toBe("- x\n\nPara");
    expect(left("- x\n  - y|\n\nPara")).toBe("- x\n\nPara");
    expect(left("- x\n|- a\n- b|\n\nPara")).toBe("- x\n\nPara");
    expect(left("- a|\n\nPara")).toBe("Para");
    expect(left("- x\n- a|\n- b\n\nPara")).toBe("- x\n- b\n\nPara");
    expect(left("- x\n\n- a|\n\nPara")).toBe("- x\n\nPara");
    expect(left("- x\n- a|\n\n")).toBe("- x");
    expect(left("One\n\nT|wo\n\nThree")).toBe("One\n\nThree");
    edit("");
  });
  it("leaves the line alone that a selection of whole lines ends at", () => {
    const select = () => edit("|- a\n- b\n|- c\n- d");
    select();
    expect(chosenPart(view.state)?.text).toBe("- a\n- b");
    narrowToSelection(view);
    const shownPart = view.state.field(focusRange);
    expect(view.state.sliceDoc(shownPart?.from, shownPart?.to)).toBe(
      "- a\n- b",
    );
    view.destroy();
    select();
    deleteBlock(view);
    expect(view.state.doc.toString()).toBe("- c\n- d");
    view.destroy();
    select();
    duplicateBlock(view);
    expect(view.state.doc.toString()).toBe("- a\n- b\n- a\n- b\n- c\n- d");
  });
  it("moves list items with Tab and leaves other text to the page", () => {
    edit("- a\n- b|");
    expect(press("Tab")).toBe(false);
    expect(view.state.doc.toString()).toBe("- a\n  - b");
    // It is already as deep as it can be.
    press("Tab");
    expect(view.state.doc.toString()).toBe("- a\n  - b");
    press("Tab", { shiftKey: true });
    expect(view.state.doc.toString()).toBe("- a\n- b");
    view.destroy();
    edit("plain|");
    expect(press("Tab")).toBe(true);
    expect(view.state.doc.toString()).toBe("plain");
  });
});

describe("parts of a note", () => {
  const NOTE = "# A\n\nstart\n\n## B\n\ninside\n\n## C\n\nend";
  const range = () => view.state.field(focusRange);
  it("zooms into a section, keeps the cursor there and goes back", () => {
    edit(NOTE.replace("inside", "ins|ide"));
    zoomIn(view);
    expect(view.state.sliceDoc(range()?.from, range()?.to)).toBe(
      "## B\n\ninside",
    );
    expect(view.dom.querySelector("nav")?.textContent).toBe(
      "Whole note › A › B",
    );
    view.dispatch({
      selection: { anchor: 0, head: view.state.doc.length },
      userEvent: "select",
    });
    expect(shown()).toContain("|## B\n\ninside|");
    // Text at the edge belongs to the part.
    view.dispatch({
      changes: { from: range()?.to ?? 0, insert: " more" },
      userEvent: "input",
    });
    expect(view.state.sliceDoc(range()?.from, range()?.to)).toBe(
      "## B\n\ninside more",
    );
    showWholeNote(view);
    expect(range()).toBeNull();
  });
  it("shows only chosen lines, and a jump elsewhere ends it", () => {
    edit(NOTE.replace("start", "|start\n|"));
    narrowToSelection(view);
    const label = () => view.dom.querySelector("nav")?.textContent;
    expect(label()).toBe("Whole note › Line 3");
    view.dispatch({ selection: { anchor: view.state.doc.length } });
    expect(range()).toBeNull();
    expect(view.state.selection.main.head).toBe(view.state.doc.length);
    view.dispatch({ selection: { anchor: 5, head: 15 } });
    narrowToSelection(view);
    expect(label()).toBe("Whole note › Lines 3 to 6");
  });
  it("leaves hidden text alone when something is deleted at the edges", () => {
    const start = () => range()?.from ?? 0;
    edit(NOTE.replace("inside", "ins|ide"));
    zoomIn(view);
    view.dispatch({ selection: { anchor: start() } });
    deleteCharBackward(view);
    deleteGroupBackward(view);
    view.dispatch({ selection: { anchor: range()?.to ?? 0 } });
    deleteCharForward(view);
    expect(view.state.doc.toString()).toBe(NOTE);
    // A block takes the blank lines below it, but only those on screen.
    deleteBlock(view);
    expect(view.state.doc.toString()).toBe(NOTE.replace("inside", ""));
    deleteCharBackward(view);
    expect(view.state.doc.toString()).toBe(NOTE.replace("\ninside", ""));
    showWholeNote(view);
    view.dispatch({ selection: { anchor: 4 } });
    deleteCharBackward(view);
    expect(view.state.doc.toString()).toMatch(/^# A\nstart/);
  });
  it("folds by level and remembers the folds of a note", async () => {
    const folds = () => {
      const lines: string[] = [];
      foldedRanges(view.state).between(0, 1e9, (from) => {
        lines.push(view.state.doc.lineAt(from).text);
      });
      return lines;
    };
    edit(NOTE, { notePlace: "v:a.md" });
    foldToLevel(2)(view);
    expect(folds()).toEqual(["## B", "## C"]);
    view.dispatch({ selection: { anchor: view.state.doc.line(5).from } });
    foldHere(view);
    expect(folds()).toEqual(["## C"]);
    view.destroy();
    // The section moved since then.
    edit(`# New\n\n${NOTE}`, { notePlace: "v:a.md" });
    await new Promise((done) => setTimeout(done, 5));
    expect(folds()).toEqual(["## C"]);
    view.destroy();
    edit(NOTE, { notePlace: "v:b.md" });
    await new Promise((done) => setTimeout(done, 5));
    expect(folds()).toEqual([]);
  });

  it("keeps the folds of a note that gets another name", async () => {
    const folded = async (notePlace: string) => {
      edit(NOTE, { notePlace });
      await new Promise((done) => setTimeout(done, 5));
      const lines: string[] = [];
      foldedRanges(view.state).between(0, 1e9, (from) => {
        lines.push(view.state.doc.lineAt(from).text);
      });
      view.destroy();
      return lines;
    };
    edit(NOTE, { notePlace: "v:Work/moved.md" });
    foldToLevel(2)(view);
    view.destroy();
    moveFolds("w", "Work", "Wrong");
    moveFolds("v", "Work/moved", "Wrong");
    moveFolds("v", "Work/moved.md", "Work/plan.md");
    moveFolds("v", "Work", "Job");
    expect(await folded("v:Job/plan.md")).toEqual(["## B", "## C"]);
    expect(await folded("v:Work/moved.md")).toEqual([]);
    edit(NOTE);
  });

  it("keeps the folds of a note with a callout that starts closed", async () => {
    const folds = () => {
      const lines: string[] = [];
      foldedRanges(view.state).between(0, 1e9, (from) => {
        lines.push(view.state.doc.lineAt(from).text);
      });
      return lines;
    };
    const open = async () => {
      edit("# A\n\n> [!note]- More\n> Text\n\n# B\ntext", {
        notePlace: "v:callout.md",
      });
      await new Promise((done) => setTimeout(done, 5));
    };
    await open();
    expect(folds()).toEqual(["> [!note]- More"]);
    view.dispatch({ selection: { anchor: view.state.doc.length } });
    foldHere(view);
    // The second time shows that opening it did not change what is kept.
    for (const _ of [1, 2]) {
      view.destroy();
      await open();
      expect(folds()).toEqual(["> [!note]- More", "# B"]);
    }
  });
});

it("writes rendered text as plain text", () => {
  expect(
    plainText(
      "<h1>T</h1><p>a<br>b</p><ol><li>x</li><li>y<ul><li>z</li></ul></li></ol><table><tr><th>1</th><th>2</th></tr></table>",
    ),
  ).toBe("T\n\na\nb\n\n1. x\n2. y\n  - z\n\n1\t2");
});

it("writes a note as plain text", () => {
  const source =
    "1. a\n2. b\n   - c\n\n   more\n\nLine  \nbreak *x*\n*y* $x^2$\n\n$$\na+b\n$$\n\n```\none\n\n  two\n```\n\n| p | q |\n| - | - |\n| 1 | 2 |\n";
  expect(plainText(clipboardHtml(source))).toBe(
    "1. a\n2. b\n  - c\n  more\n\nLine\nbreak x\ny x^2\n\na+b (1)\n\none\n\n  two\n\np\tq\n1\t2",
  );
});

import { undo } from "@codemirror/commands";
import type { EditorView } from "@codemirror/view";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import {
  createCopperEditor,
  syncCopperEditorDocument,
} from "@/features/editor/create-editor";
import { CutsPanel, requestCutAside } from "@/features/editor/cuts-panel";
import {
  cutsOf,
  followMarks,
  moveMarks,
  saveCuts,
} from "@/features/editor/note-marks";
import {
  installPassages,
  passages,
  replacePassages,
} from "@/features/editor/passage-notes";
import { passageKey } from "@/features/editor/passage-review";
import { addVersion, putVersion } from "@/features/editor/phrase-versions";
import { type TextEdit, textEdits } from "../../../shared/text-edits";
import { checkWriting } from "../../../shared/writing-checks";

const applyEdits = (text: string, edits: readonly TextEdit[]) =>
  edits.reduceRight(
    (now, { from, to, insert }) => now.slice(0, from) + insert + now.slice(to),
    text,
  );

const vault = vi.hoisted(() => ({
  marks: new Map<string, string>(),
  wait: undefined as Promise<void> | undefined,
}));
vi.mock("@/lib/copper", () => ({
  copper: {
    files: {
      loadMarks: async () => {
        const files = [...vault.marks].map(([path, marks]) =>
          marks === "damaged"
            ? { path, marks: null, damaged: true }
            : { path, marks: JSON.parse(marks) },
        );
        await vault.wait;
        return files;
      },
      saveMarks: async (_vault: string, path: string, marks: string) => {
        if (marks) vault.marks.set(path, marks);
        else vault.marks.delete(path);
      },
    },
  },
}));

let view: EditorView;
let stops: (() => void)[] = [];
const text = () => view.state.doc.toString();
const rows = () => view.state.field(passages);
function edit(doc: string, path = "a.md") {
  view = createCopperEditor({ parent: document.body, doc });
  const stop = installPassages(
    view,
    passageKey("v", path),
    () => undefined,
    () => undefined,
  );
  if (stop) stops.push(stop);
  return view;
}
beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
afterEach(() => {
  for (const stop of stops) stop();
  stops = [];
  view?.destroy();
  localStorage.clear();
  vault.marks.clear();
  vi.useRealTimers();
});
const settle = () => act(() => vi.advanceTimersByTimeAsync(1000));

describe("versions of a phrase", () => {
  it("keeps the old text while a new one is written, and swaps them", () => {
    edit("The quick fox runs.");
    view.dispatch({ selection: { anchor: 4, head: 9 } });
    addVersion(view);
    view.dispatch(view.state.replaceSelection("sl"));
    view.dispatch(view.state.replaceSelection("ow"));
    expect(text()).toBe("The slow fox runs.");
    expect(rows()[0]).toMatchObject({ quote: "slow", versions: ["quick"] });
    // Away from the phrase, text after it is only text.
    view.dispatch({ selection: { anchor: 0 } });
    view.dispatch({ selection: { anchor: 8 } });
    view.dispatch(view.state.replaceSelection("!"));
    expect(rows()[0].quote).toBe("slow");
    putVersion(view, rows()[0], "quick");
    expect(text()).toBe("The quick! fox runs.");
    expect(rows()[0]).toMatchObject({ quote: "quick", versions: ["slow"] });
    undo(view);
    expect(text()).toBe("The slow! fox runs.");
  });
});

describe("marks in the Vault", () => {
  it("moves old comments into the Vault and follows changes from outside", async () => {
    const row = { id: "1", from: 0, quote: "Hello", instruction: "why" };
    localStorage.setItem(passageKey("v", "a.md"), JSON.stringify([row]));
    stops.push(followMarks("v"));
    await settle();
    expect(JSON.parse(vault.marks.get("a.md") ?? "").passages).toEqual([row]);

    edit("Hello there");
    view.dispatch({
      effects: replacePassages.of([{ ...row, instruction: "because" }]),
    });
    await settle();
    expect(vault.marks.get("a.md")).toContain("because");

    vault.marks.set(
      "a.md",
      JSON.stringify({ passages: [{ ...row, instruction: "synced" }] }),
    );
    window.dispatchEvent(new Event("focus"));
    await settle();
    expect(rows()[0].instruction).toBe("synced");

    vault.marks.delete("a.md");
    window.dispatchEvent(new Event("focus"));
    await settle();
    expect(rows()).toEqual([]);
  });
  it("keeps cuts beside the note and gives them back", async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    stops.push(followMarks("v"));
    edit("One.\n\nTwo.\n\nThree.");
    render(
      <TooltipProvider>
        <CutsPanel view={view} vaultId="v" path="a.md" />
      </TooltipProvider>,
    );
    view.dispatch({ selection: { anchor: 6, head: 10 } });
    act(() => requestCutAside());
    expect(text()).toBe("One.\n\n\n\nThree.");
    await settle();
    expect(vault.marks.get("a.md")).toContain("Two.");
    act(() => {
      window.dispatchEvent(new Event("copper:cuts"));
    });
    await user.click(screen.getByRole("button", { name: "Put at the cursor" }));
    expect(text()).toBe("One.\n\nTwo.\n\nThree.");
    expect(cutsOf("v", "a.md")).toEqual([]);
    await settle();
    expect(vault.marks.has("a.md")).toBe(false);
  });
  it("lets go of marks that were removed while Copper was closed", async () => {
    const passage = { id: "1", from: 0, quote: "Hello", instruction: "why" };
    const cut = { id: "1", text: "x", when: 1 };
    vault.marks.set("a.md", JSON.stringify({ passages: [passage] }));
    vault.marks.set("b.md", JSON.stringify({ cuts: [cut] }));
    vault.marks.set("c.md", JSON.stringify({ passages: [passage] }));
    stops.push(followMarks("v"));
    await settle();
    expect(cutsOf("v", "b.md")).toHaveLength(1);
    for (const stop of stops.splice(0)) stop();

    // Another start knows only what is stored.
    vi.resetModules();
    vault.marks.delete("a.md");
    vault.marks.delete("b.md");
    vault.marks.set("c.md", "damaged");
    // A comment that was never saved is not a removed one.
    localStorage.setItem(passageKey("v", "new.md"), JSON.stringify([passage]));
    const later = await import("@/features/editor/note-marks");
    stops.push(later.followMarks("v"));
    await settle();
    expect(localStorage.getItem(passageKey("v", "a.md"))).toBeNull();
    expect(later.cutsOf("v", "b.md")).toEqual([]);
    expect(localStorage.getItem(passageKey("v", "c.md"))).toContain("why");
    expect([...vault.marks.keys()].sort()).toEqual(["c.md", "new.md"]);
  });
  it("keeps a comment that is saved while the files are read", async () => {
    const row = { id: "1", from: 0, quote: "Hello", instruction: "why" };
    const key = passageKey("v", "a.md");
    vault.marks.set("a.md", JSON.stringify({ passages: [row] }));
    stops.push(followMarks("v"));
    await settle();
    // The list is read before the save, and arrives after it.
    let arrive: () => void = () => undefined;
    vault.wait = new Promise((resolve) => {
      arrive = resolve;
    });
    vault.marks.delete("a.md");
    window.dispatchEvent(new Event("focus"));
    edit("Hello there");
    view.dispatch({
      effects: replacePassages.of([{ ...row, instruction: "because" }]),
    });
    await settle();
    arrive();
    vault.wait = undefined;
    await settle();
    expect(localStorage.getItem(key)).toContain("because");
    expect(vault.marks.get("a.md")).toContain("because");
  });
  it("keeps what is written in another window", async () => {
    const row = { id: "1", from: 0, quote: "Hello", instruction: "why" };
    const key = passageKey("v", "a.md");
    vault.marks.set("a.md", JSON.stringify({ passages: [row] }));
    stops.push(followMarks("v"));
    await settle();

    // Both windows have the store in common, and nothing else.
    vi.resetModules();
    const other = await import("@/features/editor/note-marks");
    const added = { ...row, id: "2", instruction: "from the other window" };
    localStorage.setItem(key, JSON.stringify([row, added]));
    other.keepMarks("v", "a.md");
    window.dispatchEvent(new Event("focus"));
    await act(() => vi.advanceTimersByTimeAsync(100));
    expect(localStorage.getItem(key)).toContain("other window");
    await settle();
    expect(vault.marks.get("a.md")).toContain("other window");
    // Once it is saved, the Vault wins again.
    vault.marks.set("a.md", JSON.stringify({ passages: [row] }));
    window.dispatchEvent(new Event("focus"));
    await settle();
    expect(localStorage.getItem(key)).not.toContain("other window");
  });
  it("saves a change of a window that closed too early", async () => {
    const cut = { id: "1", text: "x", when: 1 };
    vault.marks.set("closed.md", JSON.stringify({ cuts: [cut] }));
    const stop = followMarks("v");
    await settle();
    saveCuts("v", "closed.md", [cut, { ...cut, id: "2", text: "late" }]);
    stop();
    vi.clearAllTimers();
    vi.resetModules();
    const later = await import("@/features/editor/note-marks");
    stops.push(later.followMarks("v"));
    await settle();
    expect(vault.marks.get("closed.md")).toContain("late");
  });
  it("waits for the text of another window before it places comments", () => {
    const key = passageKey("v", "a.md");
    const row = { id: "1", from: 6, quote: "there", instruction: "why" };
    localStorage.setItem(key, JSON.stringify([row]));
    edit("Hello there");
    const elsewhere = (from: number) => {
      const next = JSON.stringify([{ ...row, from }]);
      localStorage.setItem(key, next);
      window.dispatchEvent(new StorageEvent("storage", { key }));
      return next;
    };
    const next = elsewhere(10);
    expect(rows()).toEqual([row]);
    syncCopperEditorDocument(view, "Oh, Hello there");
    expect(rows()).toMatchObject([{ from: 10 }]);
    expect(localStorage.getItem(key)).toBe(next);
    // From here on, this window writes again.
    view.dispatch({ changes: { from: 0, insert: "!" } });
    expect(localStorage.getItem(key)).toContain('"from":11');
  });
  it("follows a renamed note", async () => {
    vault.marks.set(
      "a.md",
      JSON.stringify({ cuts: [{ id: "1", text: "x", when: 1 }] }),
    );
    stops.push(followMarks("v"));
    await settle();
    moveMarks("v", "a.md", "b/c.md");
    await settle();
    expect([...vault.marks.keys()]).toEqual(["b/c.md"]);
    expect(cutsOf("v", "b/c.md")).toHaveLength(1);
  });
});

describe("edits of a whole text", () => {
  it.each([
    ["a\nb\nc", "a\nB\nc"],
    ["a\nb", "a"],
    ["a", "a\nb\nc"],
    ["a\nb\nc\n", "x\na\nc\nd\n"],
    ["", "new"],
    ["a\n\nb", "a\n\nb changed\n"],
    ["one\ntwo\nthree\nfour", "zero\ntwo\nfour\nfive"],
  ])("leads from %j to %j", (before, after) => {
    const edits = textEdits(before, after);
    expect(applyEdits(before, edits)).toBe(after);
    for (const { from, to, before: old } of edits)
      expect(before.slice(from, to)).toContain(old);
  });
});

describe("writing checks", () => {
  const find = (source: string) =>
    checkWriting(source).hints.map(({ kind, from, to }) => [
      kind,
      source.slice(from, to),
    ]);
  it("finds repeats, passive voice, fillers and hard words in English", () => {
    expect(
      find(
        "---\nx: very very\n---\nThe the plan was written by us, and it is really good. We utilize `very very` it for the team.\n\n- That is done quickly with the help of it.",
      ),
    ).toEqual([
      ["repeat", "The the"],
      ["passive", "was written"],
      ["filler", "really"],
      ["simple", "utilize"],
      ["passive", "is done"],
      ["adverb", "quickly"],
    ]);
  });
  it("takes no words together that have something between them", () => {
    for (const source of [
      "Set `a` and `b` and `c`.",
      "The $x$ and $y$ and $z$ here.",
      "See https://a.b and https://c.d and more.",
      "It is **and** and.",
      "Ask for <b>the</b> the.",
      "One and %%two%% and.",
      "The name of the field is prior_to and that is all of it.",
    ])
      expect(find(source)).toEqual([]);
    expect(find("**and and** `a`")).toEqual([["repeat", "and and"]]);
  });
  it("finds long sentences in every language and leaves code alone", () => {
    const long = `${"wort ".repeat(40).replace(/wort /g, (_, at) => `w${at} `)}ende.`;
    expect(find(`# ${long}\n\n${long} Kurz.`)).toEqual([["long", long]]);
    expect(find(`\`\`\`\n${long}\n\`\`\``)).toEqual([]);
    expect(checkWriting("").average).toBe(0);
  });
});

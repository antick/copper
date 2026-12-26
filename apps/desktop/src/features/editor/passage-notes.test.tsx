import { undo } from "@codemirror/commands";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { setAssistantReady } from "@/features/assistant/assistant-store";
import { copper } from "@/lib/copper";
import { Reader } from "@/reader/reader";
import { createCopperEditor, syncCopperEditorDocument } from "./create-editor";
import {
  clearDocumentDraft,
  documentDraftKey,
  keepDocumentDraft,
} from "./document-drafts";
import { passages, reorderSections, replacePassages } from "./passage-notes";
import { PassageNotes } from "./passage-notes-panel";
import {
  annotatedPaths,
  passageKey,
  pendingAnswer,
  recordAnswer,
  renamePassages,
  requestReview,
  takeReview,
  trashWithPassages,
} from "./passage-review";

const doc = "One two One";
function setup(mode: "add" | "list", vaultId = "a", path = "docs/Test.md") {
  const view = createCopperEditor({ parent: document.body, doc });
  view.dispatch({ selection: { anchor: 0, head: 3 } });
  const openNote = vi.fn();
  const makeIssue = vi.fn().mockResolvedValue(true);
  const ui = render(
    <PassageNotes
      view={view}
      vaultId={vaultId}
      path={path}
      openNote={openNote}
      mode={mode}
      list={vi.fn()}
      close={() => {}}
      conflict={false}
      makeIssue={makeIssue}
    />,
  );
  return {
    view,
    makeIssue,
    openNote,
    dispose: () => {
      ui.unmount();
      view.destroy();
    },
  };
}

afterEach(() => {
  cleanup();
  localStorage.clear();
  setAssistantReady(false);
  vi.restoreAllMocks();
});

function save(text: string) {
  fireEvent.change(screen.getByLabelText("Annotation"), {
    target: { value: text },
  });
  fireEvent.click(screen.getByText("Save"));
}

it("retains edits only in the source vault and converts an annotation to a task", async () => {
  const first = setup("add");
  save("Check");
  fireEvent.click(screen.getByText("Edit"));
  save("Clarify");
  expect(first.view.state.doc.toString()).toBe(doc);
  expect(first.view.dom.querySelector(".cm-copper-passage")?.textContent).toBe(
    "One",
  );
  first.dispose();
  const other = setup("list", "b");
  expect(screen.queryByText("Clarify")).toBeNull();
  other.dispose();
  const second = setup("list");
  expect(screen.getByText("Clarify")).toBeTruthy();
  fireEvent.click(screen.getByText("Create task"));
  expect(second.makeIssue).toHaveBeenCalledWith(
    "Clarify\n\n> One\n\nSource: docs/Test.md",
  );
  await screen.findByText(/Select a passage/);
  second.dispose();
});

function batch() {
  setAssistantReady(true);
  const run = vi
    .spyOn(copper.assistant, "run")
    .mockResolvedValueOnce({
      provider: "chatgpt",
      text: "First",
      model: "test",
    })
    .mockResolvedValueOnce({
      provider: "chatgpt",
      text: "Second",
      model: "test",
    });
  const ui = setup("list");
  act(() =>
    ui.view.dispatch({
      effects: replacePassages.of([
        {
          id: crypto.randomUUID(),
          from: 0,
          quote: "One",
          instruction: "Expand",
        },
        {
          id: crypto.randomUUID(),
          from: 4,
          quote: "two",
          instruction: "Capitalize",
        },
      ]),
    }),
  );
  expect(run).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Review with AI (2)"));
  return { ...ui, run };
}

it("sends only marked passages and accepts or rejects individually as undoable edits", async () => {
  const { view, run, dispose } = batch();
  await screen.findByText("Second");
  expect(run).toHaveBeenCalledTimes(2);
  expect(run.mock.calls[0][0]).toEqual({
    vaultId: "a",
    origin: ["docs/Test.md"],
    requestId: expect.any(String),
    task: "rewrite",
    instruction: "Expand",
    sources: [{ title: "Test", text: "One", path: "" }],
  });
  expect(view.state.doc.toString()).toBe(doc);
  fireEvent.click(screen.getAllByText("Accept")[0]);
  expect(view.state.field(passages)[0].from).toBe(6);
  fireEvent.click(screen.getByText("Reject"));
  expect(view.state.doc.toString()).toBe("First two One");
  act(() => {
    undo(view);
  });
  expect(view.state.doc.toString()).toBe(doc);
  dispose();
});

it("does not apply a stale proposal to another matching occurrence", async () => {
  const { view, dispose } = batch();
  await screen.findByText("Second");
  act(() => view.dispatch({ changes: { from: 0, to: 3, insert: "Changed" } }));
  expect(screen.getByRole("alert").textContent).toContain("passage changed");
  fireEvent.click(screen.getAllByText("Accept")[0]);
  expect(view.state.doc.toString()).toBe("Changed two One");
  dispose();
});

it("keeps a draft as stale if its passage disappears before saving", () => {
  const ui = setup("add");
  act(() =>
    ui.view.dispatch({ changes: { from: 0, to: doc.length, insert: "" } }),
  );
  save("Check");
  expect(screen.getByRole("alert").textContent).toContain("passage changed");
  expect(ui.view.dom.querySelector(".cm-copper-passage")).toBeNull();
  ui.dispose();
});

it("cancels the active request and stops the queue when closing", async () => {
  setAssistantReady(true);
  const cancel = vi.spyOn(copper.assistant, "cancel").mockResolvedValue(null);

  const run = vi.spyOn(copper.assistant, "run").mockResolvedValue({
    provider: "chatgpt",
    model: "test",
    text: "Late answer",
  });
  const ui = setup("add");
  save("Clarify");
  act(() =>
    ui.view.dispatch({
      effects: replacePassages.of([
        ...ui.view.state.field(passages),
        {
          id: crypto.randomUUID(),
          from: 4,
          quote: "two",
          instruction: "Capitalize",
        },
      ]),
    }),
  );
  fireEvent.click(screen.getByText("Review with AI (2)"));
  ui.dispose();
  expect(cancel).toHaveBeenCalledWith(run.mock.calls[0][0].requestId);
  await Promise.resolve();
  expect(run).toHaveBeenCalledTimes(1);
});

it("includes only selected notes, carries pending reviews across a rename and applies in the target editor", async () => {
  setAssistantReady(true);
  for (const path of ["folder/Other.md", "Private.md"]) {
    const source = setup("add", "a", path);
    save(`Improve ${path}`);
    source.dispose();
  }
  const read = vi
    .spyOn(copper.files, "read")
    .mockResolvedValue([
      doc,
      { hash: "abc", size: doc.length, mtimeNs: 1, path: "folder/Other.md" },
    ]);
  const run = vi
    .spyOn(copper.assistant, "run")
    .mockResolvedValue({ provider: "chatgpt", model: "test", text: "Revised" });
  const current = setup("add");
  save("Improve current");
  expect(screen.getByText("Review with AI (1)")).toBeTruthy();
  fireEvent.click(screen.getByLabelText(/folder\/Other.md/));
  fireEvent.click(screen.getByText("Review with AI (2)"));
  fireEvent.click(await screen.findByText("Open to review"));
  expect(current.openNote).toHaveBeenCalledWith("folder/Other.md");
  expect(takeReview("a", "folder/Other.md")).toBe(true);
  expect(read).toHaveBeenCalledTimes(1);
  expect(read).toHaveBeenCalledWith("a", "folder/Other.md");
  expect(run.mock.calls.map(([request]) => request.sources?.[0].title)).toEqual(
    ["Test", "Other"],
  );
  expect(current.view.state.doc.toString()).toBe(doc);
  current.dispose();
  renamePassages("a", "folder", "new");
  renamePassages("a", "new/Other.md", "new/Renamed.md");
  expect(annotatedPaths("a")).toEqual([
    "Private.md",
    "docs/Test.md",
    "new/Renamed.md",
  ]);
  const target = setup("list", "a", "new/Renamed.md");
  fireEvent.click(screen.getByText("Accept"));
  expect(target.view.state.doc.toString()).toBe("Revised two One");
  target.dispose();
});

it("skips an annotation if a dirty draft changed the passage", async () => {
  setAssistantReady(true);
  const source = setup("add", "a", "Draft.md");
  save("Improve");
  source.dispose();
  const draft = documentDraftKey("a", "Draft.md");
  keepDocumentDraft(draft, { contents: "Different", baseHash: "abc" });
  const read = vi.spyOn(copper.files, "read");
  const run = vi.spyOn(copper.assistant, "run");
  const current = setup("list");
  try {
    fireEvent.click(screen.getByLabelText(/Draft.md/));
    fireEvent.click(screen.getByText("Review with AI (1)"));
    expect((await screen.findByRole("alert")).textContent).toContain("skipped");
    expect(read).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
  } finally {
    clearDocumentDraft(draft);
    current.dispose();
  }
});

it("keeps unchanged marks through sync and persists unambiguous shifts", () => {
  const ui = setup("add");
  save("Keep");
  const original = ui.view.state.field(passages)[0];
  const unique = { ...original, id: "two", quote: "two", from: 4 };
  act(() =>
    ui.view.dispatch({ effects: replacePassages.of([original, unique]) }),
  );
  act(() => syncCopperEditorDocument(ui.view, `${doc}!`));
  expect(ui.view.state.field(passages)).toEqual([original, unique]);
  act(() => syncCopperEditorDocument(ui.view, `New ${doc}!`));
  expect(ui.view.state.field(passages).map((row) => row.from)).toEqual([4, 8]);
  act(() => syncCopperEditorDocument(ui.view, "Different two One?"));
  const expected = [
    { ...original, from: -1 },
    { ...unique, from: 10 },
  ];
  expect(ui.view.state.field(passages)).toEqual(expected);
  expect(
    JSON.parse(localStorage.getItem(passageKey("a", "docs/Test.md")) ?? "[]"),
  ).toEqual(expected);
  ui.dispose();
});

it.each(["Changed two One", "One", "One two One two One"])(
  "does not retarget an ambiguous mark after sync to %s",
  (contents) => {
    const ui = setup("add");
    save("Check");
    act(() => syncCopperEditorDocument(ui.view, contents));
    expect(ui.view.state.field(passages)[0].from).toBe(-1);
    act(() => syncCopperEditorDocument(ui.view, doc));
    expect(ui.view.state.field(passages)[0].from).toBe(-1);
    ui.dispose();
  },
);

it.each(["docs/Test.md", "docs"])(
  "clears only the trashed annotations and suggestions after successful trash of %s",
  async (path) => {
    const file = "docs/Test.md";
    const key = passageKey("a", file);
    const ui = setup("add");
    save("Check");
    const row = ui.view.state.field(passages)[0];
    ui.dispose();
    for (const [vault, note] of [
      ["b", file],
      ["a", "docs2/Test.md"],
      ["a", "docs/nested/Test.md"],
    ])
      localStorage.setItem(passageKey(vault, note), JSON.stringify([row]));
    recordAnswer(key, row, "Change");
    requestReview("a", file);
    const trash = vi
      .spyOn(copper.files, "trash")
      .mockRejectedValueOnce(new Error("Failed"))
      .mockResolvedValue(undefined);
    await expect(trashWithPassages("a", path)).rejects.toThrow("Failed");
    expect(localStorage.getItem(key)).toBeTruthy();
    expect(pendingAnswer(key, row)).toBe("Change");
    await trashWithPassages("a", path);
    expect(trash).toHaveBeenCalledWith("a", path);
    expect(annotatedPaths("a")).toEqual(
      path === "docs"
        ? ["docs2/Test.md"]
        : ["docs/nested/Test.md", "docs2/Test.md"],
    );
    expect(annotatedPaths("b")).toEqual([file]);
    expect(takeReview("a", file)).toBe(false);
    expect(pendingAnswer(key, row)).toBe("");
    const reused = setup("list");
    expect(reused.view.state.field(passages)).toEqual([]);
    recordAnswer(key, row, "Late answer");
    expect(pendingAnswer(key, row)).toBe("");
    reused.dispose();
  },
);

it("keeps highlights and suggestions on their sections through reader reorder and undo", () => {
  const ui = setup("list");
  const { view } = ui;
  const source = "# Intro\nKeep\n## A\nSame\n## Longer\nSame\n";
  const key = passageKey("a", "docs/Test.md");
  const rows = ["Keep", "Same", "Same"].map((quote, i) => ({
    quote,
    id: crypto.randomUUID(),
    instruction: "Check",
    from: i === 2 ? source.lastIndexOf(quote) : source.indexOf(quote),
  }));
  act(() => {
    syncCopperEditorDocument(view, source);
    view.dispatch({ effects: replacePassages.of(rows) });
  });
  recordAnswer(key, rows[1], "Revised");
  render(
    <Reader
      source={source}
      identity="test"
      name="Test.md"
      image={async () => undefined}
      edit={vi.fn()}
      issue={vi.fn()}
      link={vi.fn()}
      reorder={(text, swap) => reorderSections(view, text, swap)}
    />,
  );
  fireEvent.click(screen.getByText("Outline"));
  fireEvent.click(screen.getByText("Edit order"));
  fireEvent.keyDown(screen.getByRole("button", { name: "A", hidden: true }), {
    key: "ArrowDown",
    altKey: true,
  });
  const moved = view.state.doc.toString();
  expect(moved).toBe("# Intro\nKeep\n## Longer\nSame\n## A\nSame\n");
  const marks = view.state.field(passages);
  expect(marks.map((row) => row.from)).toEqual([
    source.indexOf("Keep"),
    moved.lastIndexOf("Same"),
    moved.indexOf("Same"),
  ]);
  expect(view.dom.querySelectorAll(".cm-copper-passage")).toHaveLength(3);
  expect(JSON.parse(localStorage.getItem(key) ?? "[]")).toEqual(marks);
  expect(pendingAnswer(key, marks[1])).toBe("Revised");
  act(() => {
    undo(view);
  });
  expect(view.state.field(passages)).toEqual(rows);
  ui.dispose();
});

it("warns about damaged annotations and keeps valid notes selectable", () => {
  setAssistantReady(true);
  const valid = setup("add", "a", "Valid.md");
  save("Improve this");
  valid.dispose();
  localStorage.setItem(passageKey("a", "Broken.md"), "{");
  localStorage.setItem(passageKey("a", "Invalid.md"), "[{}]");
  const current = setup("list");
  const warning = screen.getByRole("alert");
  expect(warning).toHaveTextContent("Broken.md");
  expect(warning).toHaveTextContent("Invalid.md");
  const option = screen.getByLabelText(/Valid.md/);
  expect(option).not.toBeChecked();
  fireEvent.click(option);
  expect(screen.getByText("Review with AI (1)")).toBeEnabled();
  expect(localStorage.getItem(passageKey("a", "Broken.md"))).toBe("{");
  current.dispose();
});

it("rechecks the next passage after awaiting the first response", async () => {
  const { view, run, dispose } = batch();
  try {
    expect(run).toHaveBeenCalledTimes(1);
    act(() =>
      view.dispatch({ changes: { from: 4, to: 7, insert: "different" } }),
    );
    await screen.findByText("First");
    expect(run).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/were skipped/)).toBeTruthy();
  } finally {
    dispose();
  }
});

it("rechecks a selected note between provider calls", async () => {
  setAssistantReady(true);
  const key = passageKey("a", "Other.md");
  localStorage.setItem(
    key,
    JSON.stringify([
      { id: "1", from: 0, quote: "One", instruction: "Expand" },
      { id: "2", from: 4, quote: "two", instruction: "Clarify" },
    ]),
  );
  const revision = {
    hash: "a",
    size: doc.length,
    mtimeNs: 1,
    path: "Other.md",
  };
  vi.spyOn(copper.files, "read")
    .mockResolvedValueOnce([doc, revision])
    .mockResolvedValue(["One changed", revision]);
  const run = vi
    .spyOn(copper.assistant, "run")
    .mockResolvedValue({ provider: "chatgpt", model: "test", text: "First" });
  const ui = setup("list");
  try {
    fireEvent.click(screen.getByLabelText(/Other.md/));
    fireEvent.click(screen.getByText("Review with AI (2)"));
    await screen.findByText(/were skipped/);
    expect(run).toHaveBeenCalledTimes(1);
  } finally {
    ui.dispose();
  }
});

it("skips a queued annotation removed while the first request runs", async () => {
  const { view, run, dispose } = batch();
  try {
    const first = view.state.field(passages)[0];
    act(() => view.dispatch({ effects: replacePassages.of([first]) }));
    await screen.findByText(/were skipped/);
    expect(run).toHaveBeenCalledTimes(1);
  } finally {
    dispose();
  }
});

it("preserves displaced annotations separately and moves every source and pending answer", () => {
  const key = (path: string) => passageKey("a", path);
  const row = { id: "b", from: 0, quote: "One", instruction: "Improve" };
  for (const path of ["Old/A.md", "Old/B.md", "Old/C.md"])
    localStorage.setItem(key(path), JSON.stringify([row]));
  const displaced = JSON.stringify([{ ...row, id: "other" }]);
  localStorage.setItem(key("New/B.md"), displaced);
  localStorage.setItem(key("New/D.md"), displaced);
  recordAnswer(key("Old/B.md"), row, "Revised");
  expect(renamePassages("a", "Old", "New")).toContain("New/B.md");
  expect(annotatedPaths("a")).toEqual(["New/A.md", "New/B.md", "New/C.md"]);
  expect(localStorage.getItem(key("New/B.md"))).toBe(JSON.stringify([row]));
  expect(pendingAnswer(key("New/B.md"), row)).toBe("Revised");
  expect(
    Object.values(localStorage).filter((value) => value === displaced),
  ).toHaveLength(2);
  renamePassages("a", "New", "Old");
  expect(annotatedPaths("a")).toEqual(["Old/A.md", "Old/B.md", "Old/C.md"]);
  expect(pendingAnswer(key("Old/B.md"), row)).toBe("Revised");
  recordAnswer(key("Old/B.md"), row, "");
});

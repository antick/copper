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
import { createCopperEditor } from "./create-editor";
import {
  clearDocumentDraft,
  documentDraftKey,
  keepDocumentDraft,
} from "./document-drafts";
import { passages, replacePassages } from "./passage-notes";
import { PassageNotes } from "./passage-notes-panel";
import { annotatedPaths, renamePassages, takeReview } from "./passage-review";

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

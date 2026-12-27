import { markdown } from "@codemirror/lang-markdown";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NOTE_MOVED_EVENT, tellNoteMoved } from "@/features/editor/note-moved";
import { passageKey } from "@/features/editor/passage-review";
import {
  requestSectionMove,
  useSectionMoves,
} from "@/features/editor/use-section-moves";
import { vaultKeys } from "@/features/vault/queries";
import { createNoteResolver } from "../../../shared/link-resolver";

const files = new Map<string, string>();
const notes = () =>
  [...files.keys()].map((path) => ({
    path,
    title: path.replace(/^.*\/|\.md$/g, ""),
  }));
let view: EditorView;
beforeEach(() => {
  localStorage.clear();
  files.clear();
  for (const path of ["Plan.md", "Home/Index.md", "Work/Index.md"])
    files.set(path, "text\n");
  files.set("Old/Plan.md", "# Old plan\n");
  files.set("n.md", "[[Plan]] and [[Old/Plan]]\n");
  vi.stubGlobal("confirm", () => true);
  window.copperDesktop = {
    on: () => () => undefined,
    invoke: async (command: string, args: Record<string, string>) => {
      const path = args.path ?? "";
      if (command === "read_file")
        return [files.get(path), { path, hash: files.get(path) }];
      if (command === "save_file" || command === "create_file") {
        files.set(path, args.contents ?? "");
        return command === "create_file" ? path : { path, hash: args.contents };
      }
      if (command === "archive_file") return `Archive/${path}`;
      if (command === "list_notes") return notes();
      if (command === "list_backlinks") return [{ sourcePath: "n.md" }];
      return [];
    },
  } as unknown as typeof window.copperDesktop;
});
afterEach(() => {
  view.destroy();
  vi.unstubAllGlobals();
});

function open(path: string, text: string) {
  view = new EditorView({
    state: EditorState.create({ doc: text, extensions: markdown() }),
  });
  document.body.append(view.dom);
  const client = new QueryClient();
  client.setQueryData(vaultKeys.tree("v"), {
    name: "V",
    path: "",
    kind: "directory",
    children: [...files.keys()].map((file) => ({
      name: file,
      path: file,
      kind: "file",
      fileKind: "markdown",
      children: [],
    })),
  });
  function Host() {
    return useSectionMoves({ vaultId: "v", path, view });
  }
  render(
    <QueryClientProvider client={client}>
      <Host />
    </QueryClientProvider>,
  );
}
const opens = (text: string) =>
  [...text.matchAll(/\[\[([^\]|#]+)/g)].map(([, name]) =>
    createNoteResolver(notes())(name ?? ""),
  );
async function answer(label: string, value: string, button: string) {
  fireEvent.change(await screen.findByLabelText(label), { target: { value } });
  fireEvent.click(screen.getByRole("button", { name: button }));
}

it("splits with the footnotes and the headings of each part", async () => {
  open(
    "New/Book.md",
    "Intro[^i]\n\n## Q3: *what* next?\n\none[^a]\n\n## End\n\ntwo\n\n[^a]: Source A\n[^i]: Source I\n",
  );
  act(() => requestSectionMove("split"));
  await waitFor(() =>
    expect(view.state.doc.toString()).toBe(
      "Intro[^i]\n\n- [[Q3 what next]]\n- [[End]]\n\n[^i]: Source I\n",
    ),
  );
  expect(files.get("New/Q3 what next.md")).toBe(
    "# Q3: *what* next?\n\none[^a]\n\n[^a]: Source A\n",
  );
  expect(files.get("New/End.md")).toBe("two\n");
});

it("moves footnotes with a section and leaves the others", async () => {
  const text = "One[^1]\n\n## Tea\n\nTwo[^2]\n\n[^1]: First\n[^2]: Second\n";
  files.set("Work/Index.md", "Other[^2]\n\n[^2]: Mine\n");
  open("n2.md", text);
  view.dispatch({ selection: { anchor: text.indexOf("Tea") } });
  act(() => requestSectionMove("to-note"));
  await answer("Note", "Work/Index.md", "Move");
  await waitFor(() =>
    expect(view.state.doc.toString()).toBe("One[^1]\n\n\n[^1]: First\n"),
  );
  expect(files.get("Work/Index.md")).toBe(
    "Other[^2]\n\n[^2]: Mine\n\n## Tea\n\nTwo[^1]\n\n[^1]: Second\n",
  );
});

it("splits into notes whose names other notes have too", async () => {
  open("New/Book.md", "# Plan\n\none\n\n# Index\n\ntwo\n");
  act(() => requestSectionMove("split"));
  await waitFor(() =>
    expect(opens(view.state.doc.toString())).toEqual([
      "New/Plan.md",
      "New/Index.md",
    ]),
  );
});

it("moves a section to a new note whose name another note has", async () => {
  open("New/Book.md", "# Index\n\ntwo\n");
  view.dispatch({ selection: { anchor: 0, head: view.state.doc.length } });
  act(() => requestSectionMove("to-new"));
  await answer("Name of the note", "Index", "Move");
  await waitFor(() =>
    expect(opens(view.state.doc.toString())).toEqual(["New/Index.md"]),
  );
});

it("merges without touching links to a note of the same name", async () => {
  open("Old/Plan.md", "# Old plan\n");
  act(() => requestSectionMove("merge"));
  await answer("Note", "Work/Index.md", "Merge");
  await waitFor(() =>
    expect(opens(files.get("n.md") ?? "")).toEqual([
      "Plan.md",
      "Work/Index.md",
    ]),
  );
  expect(files.get("Home/Index.md")).toBe("text\n");
});

it("merges footnotes under free names, and comments follow to Archive", async () => {
  files.set("Work/Index.md", "Coffee[^1]\n\n[^1]: Brazil\n");
  files.set("Old/Plan.md", "# Tea\n\nTea[^1]\n\n[^1]: China\n");
  const comment = JSON.stringify([
    { id: "c", from: 2, quote: "Tea", instruction: "Which?" },
  ]);
  localStorage.setItem(passageKey("v", "Old/Plan.md"), comment);
  open("Old/Plan.md", files.get("Old/Plan.md") ?? "");
  act(() => requestSectionMove("merge"));
  await answer("Note", "Work/Index.md", "Merge");
  await waitFor(() =>
    expect(
      localStorage.getItem(passageKey("v", "Archive/Old/Plan.md")),
    ).toContain("Which?"),
  );
  expect(localStorage.getItem(passageKey("v", "Old/Plan.md"))).toBeNull();
  expect(files.get("Work/Index.md")).toBe(
    "Coffee[^1]\n\n[^1]: Brazil\n\n## Tea\n\nTea[^2]\n\n[^2]: China\n",
  );
});

it("lets the main window move tabs and comments itself", () => {
  const moved = { vaultId: "v", from: "a.md", to: "Archive/a.md" };
  const heard = vi.fn((event: Event) => event.preventDefault());
  localStorage.setItem(passageKey("v", "a.md"), "[]");
  window.addEventListener(NOTE_MOVED_EVENT, heard, { once: true });
  view = new EditorView();
  expect(tellNoteMoved(moved)).toBe("");
  expect(heard.mock.lastCall?.[0]).toHaveProperty("detail", moved);
  expect(localStorage.getItem(passageKey("v", "a.md"))).toBe("[]");
});

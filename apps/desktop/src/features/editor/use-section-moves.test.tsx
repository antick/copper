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
  view = new EditorView({ state: EditorState.create({ doc: text }) });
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

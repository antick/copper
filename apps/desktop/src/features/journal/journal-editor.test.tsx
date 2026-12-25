import { EditorView } from "@codemirror/view";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createRef } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  JournalEditor,
  type JournalEditorHandle,
} from "@/features/journal/journal-editor";
import { JournalMarkdown } from "@/features/journal/journal-markdown";

const mocks = vi.hoisted(() => ({
  save: vi.fn(async () => "attachments/my shot.png"),
  readBinary: vi.fn(async () => new Uint8Array(4)),
}));
vi.mock("@/lib/copper", () => ({
  copper: {
    files: {
      savePastedImage: mocks.save,
      binaryMetadata: async () => ({ mimeType: "image/png", size: 4 }),
      readBinary: mocks.readBinary,
    },
    search: { suggestLinks: async () => [] },
  },
}));
beforeEach(() => {
  mocks.save.mockClear();
  mocks.readBinary.mockClear();
  URL.createObjectURL = vi.fn(() => "blob:image");
  URL.revokeObjectURL = vi.fn();
});

function setup(value = "", extra: { readOnly?: boolean } = {}) {
  const spies = { onChange: vi.fn(), onSubmit: vi.fn(), onCancel: vi.fn() };
  const ref = createRef<JournalEditorHandle>();
  const ui = (text: string) => (
    <JournalEditor
      ref={ref}
      vaultId="v"
      label="Journal entry"
      value={text}
      {...spies}
      {...extra}
    />
  );
  const result = render(ui(value));
  const box = screen.getByRole("textbox", { name: "Journal entry" });
  const view = EditorView.findFromDOM(box);
  if (!view) throw new Error("No editor");
  return {
    ...spies,
    ref,
    box,
    view,
    show: (text: string) => result.rerender(ui(text)),
  };
}
const text = (view: EditorView) => view.state.doc.toString();

function paste(
  box: HTMLElement,
  data: Record<string, string>,
  files: File[] = [],
) {
  const event = new Event("paste", { bubbles: true, cancelable: true });
  Object.assign(event, {
    clipboardData: {
      types: Object.keys(data),
      files,
      getData: (type: string) => data[type] ?? "",
    },
  });
  fireEvent(box, event);
}

describe("JournalEditor", () => {
  it("saves with Ctrl+Enter without adding a line, and cancels with Escape", () => {
    const { box, view, onSubmit, onCancel } = setup("Hi");
    fireEvent.keyDown(box, { key: "Enter", ctrlKey: true });
    expect(onSubmit).toHaveBeenCalledOnce();
    expect(text(view)).toBe("Hi");
    fireEvent.keyDown(box, { key: "Escape" });
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it("clears after a save without reporting a change", () => {
    const { view, show, onChange } = setup("Hi");
    show("");
    expect(text(view)).toBe("");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("adds a checklist line and wraps the selection in a link", () => {
    const { view, ref, onChange } = setup("Plan");
    view.dispatch({ selection: { anchor: 4 } });
    ref.current?.insert("- [ ] ", "", true);
    expect(onChange).toHaveBeenLastCalledWith("Plan\n- [ ] ");
    view.dispatch({ selection: { anchor: 0, head: 4 } });
    ref.current?.insert("[[", "]]");
    expect(onChange).toHaveBeenLastCalledWith("[[Plan]]\n- [ ] ");
  });

  it("pastes formatted text as Markdown and images as files", async () => {
    const { box, onChange } = setup();
    paste(box, { "text/plain": "Hi", "text/html": "<b>Hi</b>" });
    expect(onChange).toHaveBeenLastCalledWith("**Hi**");
    const image = new File(["x"], "image.png", { type: "image/png" });
    paste(box, {}, [image]);
    await waitFor(() =>
      expect(onChange).toHaveBeenLastCalledWith(
        "**Hi**![](attachments/my%20shot.png)",
      ),
    );
    expect(mocks.save).toHaveBeenCalledWith("v", expect.any(String), image);
  });

  it("changes nothing while an entry is being saved", () => {
    const { box, view, ref, onChange } = setup("Hi", { readOnly: true });
    ref.current?.insert("#");
    paste(box, { "text/plain": "x", "text/html": "<b>x</b>" });
    expect(text(view)).toBe("Hi");
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("images in entries", () => {
  it("shows a Vault image at its size and leaves web images as text", async () => {
    render(
      <JournalMarkdown
        vaultId="v"
        source={
          "![My shot|200](attachments/my%20shot.png)\n\n![Web](https://a.b/c.png)"
        }
      />,
    );
    const image = await screen.findByRole("img", { name: "My shot" });
    expect(image).toHaveStyle({ width: "200px" });
    expect(mocks.readBinary).toHaveBeenCalledExactlyOnceWith(
      "v",
      "attachments/my shot.png",
    );
    expect(screen.getByText("Web")).toBeVisible();
    expect(screen.getAllByRole("img")).toHaveLength(1);
  });
});

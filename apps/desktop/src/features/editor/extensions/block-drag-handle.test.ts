import type { EditorView } from "@codemirror/view";
import { afterEach, describe, expect, it } from "vitest";
import {
  createCopperEditor,
  setCopperEditorReadOnly,
} from "@/features/editor/create-editor";
import {
  dropTarget,
  nearestGap,
} from "@/features/editor/extensions/block-drag-handle";

const views: EditorView[] = [];
afterEach(() => {
  for (const view of views.splice(0)) view.destroy();
  document.body.replaceChildren();
});

function editor(livePreviewEnabled: boolean) {
  const parent = document.createElement("div");
  document.body.append(parent);
  const view = createCopperEditor({
    parent,
    doc: "- a\n- b\n",
    livePreviewEnabled,
  });
  views.push(view);
  return view;
}

describe("block drag handle", () => {
  it("picks the nearest visible gap and ignores drops far outside", () => {
    expect(nearestGap([0, 20, 40, 60], 33)).toBe(2);
    expect(nearestGap([0, null, 40, 60], 18)).toBe(0);
    expect(nearestGap([100, 120], 10, 48)).toBeNull();
    expect(nearestGap([100, 120], 160, 48)).toBe(1);
    expect(nearestGap([null, null], 10)).toBeNull();
  });

  it("maps gaps to final indexes and skips drops beside the block", () => {
    const block = {
      index: 1,
      ordered: false,
      siblings: [
        { from: 0, to: 1 },
        { from: 2, to: 3 },
        { from: 4, to: 5 },
      ],
    };
    expect(dropTarget(block, 1)).toBeNull();
    expect(dropTarget(block, 2)).toBeNull();
    expect(dropTarget(block, 0)).toBe(0);
    expect(dropTarget(block, 3)).toBe(2);
  });

  it("adds a hidden, aria-hidden handle only in live preview", () => {
    const preview = editor(true);
    const handle = preview.dom.querySelector<HTMLElement>(
      ".cm-copper-block-handle",
    );
    expect(handle).not.toBeNull();
    expect(handle).toHaveAttribute("aria-hidden", "true");
    expect(handle?.style.display).toBe("none");
    expect(
      editor(false).dom.querySelector(".cm-copper-block-handle"),
    ).toBeNull();
  });

  it("stays hidden in read-only notes", () => {
    const view = editor(true);
    setCopperEditorReadOnly(view, true);
    view.dom.dispatchEvent(
      new MouseEvent("mousemove", { clientX: 5, clientY: 5, bubbles: true }),
    );
    expect(
      view.dom.querySelector<HTMLElement>(".cm-copper-block-handle")?.style
        .display,
    ).toBe("none");
  });
});

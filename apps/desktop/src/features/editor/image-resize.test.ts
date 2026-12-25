import type { EditorView } from "@codemirror/view";
import { fireEvent, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createCopperEditor } from "@/features/editor/create-editor";
import { renderDocument } from "@/reader/render";
import { imageAlt, withImageWidth } from "../../../shared/image-size";

let view: EditorView | undefined;
beforeEach(() => {
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  view?.dom.parentElement?.remove();
  view?.destroy();
});
const load = vi.fn(async (path: string) => `blob:${path}`);
async function open(doc: string) {
  load.mockClear();
  const parent = document.body.appendChild(document.createElement("div"));
  view = createCopperEditor({ parent, doc, loadImage: load });
  const editor = view;
  await waitFor(() =>
    expect(editor.dom.querySelector(".cm-copper-image-frame")).not.toBeNull(),
  );
  const frame = () =>
    editor.dom.querySelector<HTMLElement>(
      ".cm-copper-image-frame",
    ) as HTMLElement;
  const choose = (label: string) =>
    fireEvent.click(
      [...frame().querySelectorAll("button")].find(
        (button) => button.textContent === label,
      ) as HTMLElement,
    );
  return { editor, frame, choose };
}

it("reads and writes widths in the image text", () => {
  expect(imageAlt("Map|400")).toEqual({ alt: "Map", width: 400 });
  expect(imageAlt("Map|400x200")).toEqual({ alt: "Map", width: 400 });
  expect(imageAlt("Map\\|400")).toEqual({ alt: "Map", width: 400 });
  expect(imageAlt("a|b")).toEqual({ alt: "a|b" });
  expect(imageAlt("in |12")).toEqual({ alt: "in |12" });
  expect(withImageWidth("Map|400", 90.4)).toBe("Map|90");
  expect(withImageWidth("Map|400", undefined)).toBe("Map");
  expect(withImageWidth("Map", 5, true)).toBe("Map\\|40");
});

it("sets a size in the note and keeps the loaded image", async () => {
  const { editor, frame, choose } = await open("Look ![Map](m.png) here\n");
  const image = frame().querySelector("img");
  expect(image?.alt).toBe("Map");
  choose("Medium");
  expect(editor.state.doc.toString()).toBe("Look ![Map|400](m.png) here\n");
  expect(frame().style.width).toBe("400px");
  expect(frame().querySelector("img")).toBe(image);
  expect(load).toHaveBeenCalledOnce();
  choose("Auto");
  expect(editor.state.doc.toString()).toBe("Look ![Map](m.png) here\n");
  expect(frame().style.width).toBe("");
});

it("resizes only the image that was changed, also in a table", async () => {
  const { editor, choose } = await open("| ![a](m.png) | ![b](m.png) |\n");
  choose("Small");
  expect(editor.state.doc.toString()).toBe(
    "| ![a\\|200](m.png) | ![b](m.png) |\n",
  );
});

it("drags a corner to a new width", async () => {
  const { editor, frame } = await open("![Map|200](m.png)\n");
  const image = frame().querySelector("img") as HTMLElement;
  image.getBoundingClientRect = () => ({ width: 200, height: 100 }) as DOMRect;
  Object.defineProperty(
    frame().parentElement?.parentElement as HTMLElement,
    "clientWidth",
    { value: 500 },
  );
  const drag = (corner: string, to: number) => {
    const handle = frame().querySelector(
      `[data-corner="${corner}"]`,
    ) as Element;
    fireEvent(
      handle,
      new MouseEvent("pointerdown", { bubbles: true, clientX: 100 }),
    );
    fireEvent(window, new MouseEvent("pointermove", { clientX: to }));
    fireEvent(window, new MouseEvent("pointerup"));
  };
  drag("se", 160);
  expect(editor.state.doc.toString()).toBe("![Map|260](m.png)\n");
  drag("sw", 60);
  expect(editor.state.doc.toString()).toBe("![Map|240](m.png)\n");
  drag("se", 9000);
  expect(editor.state.doc.toString()).toBe("![Map|500](m.png)\n");
});

it("keeps the size in reading mode and exports", () => {
  const { fragment } = renderDocument("![Map|240](m.png)");
  const image = fragment.querySelector("img");
  expect(image?.getAttribute("width")).toBe("240");
  expect(image?.alt).toBe("Map");
});

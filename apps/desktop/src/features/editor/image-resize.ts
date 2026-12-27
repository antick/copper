import type { EditorView } from "@codemirror/view";
import { MIN_IMAGE_WIDTH, withImageWidth } from "../../../shared/image-size";

export const PRESETS: { label: string; width: number | undefined }[] = [
  { label: "Auto", width: undefined },
  { label: "Small", width: 200 },
  { label: "Medium", width: 400 },
  { label: "Full width", width: 720 },
];
const IMAGE_END = /!\[([^\]]*)\]\([^)]+\)$/;
const EMBED_END = /!\[\[([^\]]*)\]\]$/;

/** Writes a width into the image that ends where the widget stands. */
export function setImageWidth(
  view: EditorView,
  dom: HTMLElement,
  width?: number,
) {
  if (view.state.readOnly || !view.dom.contains(dom)) return;
  const end = view.posAtDOM(dom);
  const line = view.state.doc.lineAt(end);
  const before = line.text.slice(0, end - line.from);
  const embed = EMBED_END.exec(before);
  const match = embed ?? IMAGE_END.exec(before);
  if (!match) return;
  const from = line.from + match.index + (embed ? 3 : 2);
  const insert = withImageWidth(match[1], width, /^\s*\|/.test(line.text));
  if (insert === match[1]) return;
  view.dispatch({
    changes: { from, to: from + match[1].length, insert },
    userEvent: "input.image-size",
  });
}

/** The Markdown of the image that a widget draws, with its description. */
export function imageSource(view: EditorView, dom: HTMLElement) {
  if (!view.dom.contains(dom)) return null;
  const to = view.posAtDOM(dom);
  const line = view.state.doc.lineAt(to);
  const before = line.text.slice(0, to - line.from);
  const embed = EMBED_END.exec(before);
  const match = embed ?? IMAGE_END.exec(before);
  if (!match) return null;
  const from = line.from + match.index;
  const text = from + (embed ? 3 : 2);
  return { from, to, text: { from: text, to: text + match[1].length } };
}

/** Shows an image at a width, or at its own size without one. */
export function showImageWidth(frame: HTMLElement, width?: number) {
  frame.style.width = width ? `${width}px` : "";
  frame.toggleAttribute("data-sized", Boolean(width));
  for (const button of frame.querySelectorAll<HTMLElement>("button")) {
    const own = button.dataset.width;
    button.setAttribute("aria-pressed", String(own === String(width ?? "")));
  }
}

/**
 * Adds corner handles and size buttons to an image. They show while the image
 * has focus, from a click or the keyboard.
 */
export function resizable(
  view: EditorView,
  dom: HTMLElement,
  image: HTMLImageElement,
): HTMLElement {
  const frame = document.createElement("span");
  frame.className = "cm-copper-image-frame";
  frame.append(image);
  if (view.state.readOnly) return frame;
  frame.tabIndex = 0;
  frame.setAttribute("role", "group");
  frame.setAttribute(
    "aria-label",
    `${image.alt || "Image"}, press Tab to change its size`,
  );
  const label = document.createElement("span");
  label.className = "cm-copper-image-label";
  label.setAttribute("aria-hidden", "true");
  frame.append(label);
  for (const corner of ["nw", "ne", "sw", "se"]) {
    const handle = document.createElement("i");
    handle.dataset.corner = corner;
    handle.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      const start = image.getBoundingClientRect().width;
      const limit = Math.max(
        MIN_IMAGE_WIDTH,
        dom.parentElement?.clientWidth || start,
      );
      const direction = corner.endsWith("w") ? -1 : 1;
      let width = start;
      const move = (next: PointerEvent) => {
        width = Math.round(
          Math.min(
            limit,
            Math.max(
              MIN_IMAGE_WIDTH,
              start + (next.clientX - event.clientX) * direction,
            ),
          ),
        );
        frame.style.width = `${width}px`;
        frame.setAttribute("data-sized", "");
        frame.setAttribute("data-resizing", "");
        label.textContent = `${width} × ${Math.round(image.getBoundingClientRect().height)}`;
      };
      const stop = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", end);
        window.removeEventListener("pointercancel", cancel);
        frame.removeAttribute("data-resizing");
      };
      const end = () => {
        stop();
        if (width !== start) setImageWidth(view, dom, width);
        frame.focus();
        view.requestMeasure();
      };
      const cancel = () => {
        stop();
        showImageWidth(frame, Number(dom.dataset.width) || undefined);
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", end);
      window.addEventListener("pointercancel", cancel);
    });
    frame.append(handle);
  }
  const sizes = document.createElement("span");
  sizes.className = "cm-copper-image-sizes";
  sizes.setAttribute("role", "group");
  sizes.setAttribute("aria-label", "Image size");
  for (const preset of PRESETS) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = preset.label;
    button.dataset.width = String(preset.width ?? "");
    button.addEventListener("click", () =>
      setImageWidth(view, dom, preset.width),
    );
    sizes.append(button);
  }
  frame.append(sizes);
  // The sizes sit below the image, which can end under the window's edge.
  frame.addEventListener("focus", () =>
    requestAnimationFrame(() => sizes.scrollIntoView?.({ block: "nearest" })),
  );
  frame.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    view.focus();
  });
  return frame;
}

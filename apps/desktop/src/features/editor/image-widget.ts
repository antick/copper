import { Facet } from "@codemirror/state";
import { type EditorView, WidgetType } from "@codemirror/view";
import { resizable, showImageWidth } from "@/features/editor/image-resize";
import { safeExternalUrl } from "@/lib/safe-url";
import { imageAlt } from "../../../shared/image-size";

/** Loads a local image from the reference exactly as the note writes it. */
export const localImageLoader = Facet.define<
  (path: string) => Promise<string>,
  ((path: string) => Promise<string>) | undefined
>({
  combine: (values) => values[0],
});

export class ImageWidget extends WidgetType {
  private readonly cleanup = new WeakMap<HTMLElement, () => void>();
  constructor(
    private readonly url: string,
    private readonly alt = "",
  ) {
    super();
  }
  eq(other: ImageWidget) {
    return this.url === other.url && this.alt === other.alt;
  }

  toDOM(view: EditorView): HTMLElement {
    const container = document.createElement("span");
    this.applyWidth(container);
    const external = safeExternalUrl(this.url);
    const show = (url: string) => {
      const image = document.createElement("img");
      image.className = "cm-copper-image";
      image.alt = imageAlt(this.alt).alt;
      image.loading = "lazy";
      image.decoding = "async";
      image.referrerPolicy = "no-referrer";
      image.src = url;
      const frame = resizable(view, container, image);
      container.replaceChildren(frame);
      this.applyWidth(container);
    };
    if (external?.startsWith("https:")) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "copper-inline-image-load";
      const host = new URL(external).host;
      button.textContent = `Load image from ${host}`;
      button.title = "Loading shares your network address with this server";
      button.setAttribute(
        "aria-label",
        `${button.textContent}. Loading shares your network address with this server.`,
      );
      button.addEventListener("click", () => show(external), { once: true });
      container.append(button);
    } else if (!external && !/^(?:[a-z][a-z\d+.-]*:|[\\/#])/i.test(this.url)) {
      const load = view.state.facet(localImageLoader);
      if (!load) {
        container.textContent = "Image unavailable";
        return container;
      }
      let disposed = false;
      let objectUrl: string | undefined;
      container.textContent = "Loading image…";
      this.cleanup.set(container, () => {
        disposed = true;
        if (objectUrl) URL.revokeObjectURL(objectUrl);
      });
      void Promise.resolve()
        .then(() => load(this.url))
        .then((url) => {
          if (disposed) {
            URL.revokeObjectURL(url);
            return;
          }
          objectUrl = url;
          show(url);
        })
        .catch(() => {
          if (!disposed) container.textContent = "Image unavailable";
        });
    } else {
      container.textContent = "Image blocked: unsupported address";
    }
    return container;
  }
  private applyWidth(container: HTMLElement) {
    const { width } = imageAlt(this.alt);
    container.dataset.url = this.url;
    container.dataset.width = String(width ?? "");
    const frame = container.querySelector<HTMLElement>(
      ".cm-copper-image-frame",
    );
    if (frame) showImageWidth(frame, width);
    const image = container.querySelector("img");
    if (image) image.alt = imageAlt(this.alt).alt;
  }
  /** A new size keeps the loaded image and the focus on it. */
  updateDOM(dom: HTMLElement, _view: EditorView, from: ImageWidget): boolean {
    if (dom.dataset.url !== this.url) return false;
    const cleanup = from.cleanup.get(dom);
    if (cleanup) this.cleanup.set(dom, cleanup);
    this.applyWidth(dom);
    return true;
  }
  destroy(dom: HTMLElement): void {
    this.cleanup.get(dom)?.();
  }
  ignoreEvent(): boolean {
    return true;
  }
}

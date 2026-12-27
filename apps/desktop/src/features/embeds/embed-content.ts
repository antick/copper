import {
  type EmbedContext,
  type EmbedView,
  noteEmbed,
} from "@/features/embeds/embed-view";
import { colorCode, diagramBlock } from "@/reader/blocks";
import { renderDocument } from "@/reader/render";

/**
 * Takes out what would mix with the note around it: anchors, line numbers and
 * headings, which would show up in its outline.
 */
export function detachContent(fragment: DocumentFragment | HTMLElement) {
  for (const heading of fragment.querySelectorAll("h1,h2,h3,h4,h5,h6")) {
    const line = document.createElement("p");
    line.className = "note-embed-heading";
    line.setAttribute("role", "heading");
    line.setAttribute("aria-level", heading.tagName[1]);
    line.append(...heading.childNodes);
    heading.replaceWith(line);
  }
  // Footnotes are at the end of the embed, but their anchors go below.
  for (const back of fragment.querySelectorAll(".footnote-backref"))
    back.remove();
  for (const link of fragment.querySelectorAll(".footnote-ref a"))
    link.replaceWith(...link.childNodes);
  for (const node of fragment.querySelectorAll("*"))
    for (const name of ["id", "data-block"]) node.removeAttribute(name);
}

/** Embeds that stand alone on their line. */
export const embedLinks = (root: ParentNode) =>
  [
    ...root.querySelectorAll<HTMLAnchorElement>(
      ":is(p,li) > a[data-embed]:only-child",
    ),
  ].filter(
    (link) =>
      link.parentElement?.textContent?.trim() === link.textContent?.trim(),
  );

/** Draws the text of an embed. Returns how to stop everything in it. */
export function fillEmbed(
  host: HTMLElement,
  text: string,
  path: string,
  context: EmbedContext,
  trail: readonly string[],
): () => void {
  let live = true;
  const urls: string[] = [];
  const stops: (() => void)[] = [];
  const { fragment } = renderDocument(text, { dropCap: false });
  detachContent(fragment);
  for (const link of embedLinks(fragment)) {
    const inner: EmbedView = noteEmbed(link.dataset.wiki ?? "", context, [
      ...trail,
      path,
    ]);
    stops.push(inner.destroy);
    const line = link.parentElement;
    if (line?.tagName === "P") line.replaceWith(inner.dom);
    else link.replaceWith(inner.dom);
  }
  for (const image of fragment.querySelectorAll<HTMLImageElement>(
    "img[data-local]",
  )) {
    const ref = image.dataset.local ?? "";
    if (!ref || /^(?:[a-z]+:|\/)/i.test(ref)) continue;
    image.onload = () => context.resized?.();
    context.image(path, ref).then(
      (url) => {
        if (!url) return;
        if (url.startsWith("blob:")) {
          if (!live) return URL.revokeObjectURL(url);
          urls.push(url);
        }
        image.src = url;
      },
      () => {
        image.title = "Image unavailable";
      },
    );
  }
  colorCode(fragment);
  for (const code of fragment.querySelectorAll("pre > code.language-mermaid"))
    stops.push(diagramBlock(code, () => undefined));
  for (const link of fragment.querySelectorAll<HTMLAnchorElement>("a[href]")) {
    const wiki = link.dataset.wiki;
    const href = link.getAttribute("href") ?? "";
    link.onclick = (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (/^https?:/i.test(href)) {
        void window.copperDesktop?.openExternal?.(href);
        return;
      }
      let written = wiki ?? href;
      if (wiki === undefined)
        try {
          written = decodeURIComponent(href);
        } catch {
          // A stray percent sign is part of the name.
        }
      const [name = "", ...rest] = written.split("#");
      const part = rest.join("#");
      if (!name.trim()) context.open(path, part);
      else
        void context
          .file(path, name)
          .then((file) => file ?? context.resolve(name))
          .then((target) => {
            if (target) context.open(target, part);
          });
    };
  }
  host.replaceChildren(fragment);
  if (!host.textContent?.trim() && !host.querySelector("img,section,figure")) {
    const line = document.createElement("p");
    line.className = "note-embed-message";
    line.textContent = "This note is empty.";
    host.append(line);
  }
  return () => {
    live = false;
    for (const stop of stops) stop();
    for (const url of urls) URL.revokeObjectURL(url);
  };
}

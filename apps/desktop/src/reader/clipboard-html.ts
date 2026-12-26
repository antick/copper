import { renderDocument } from "./render";

/** HTML of some Markdown for other apps, without anything only Copper knows. */
export function clipboardHtml(source: string): string {
  const { fragment } = renderDocument(source, { dropCap: false });
  for (const link of fragment.querySelectorAll("a[data-wiki], a[href^='#']"))
    link.replaceWith(...link.childNodes);
  // Other apps read MathML. The other copy is only for Copper's fonts.
  for (const node of fragment.querySelectorAll(".katex-html")) node.remove();
  for (const image of fragment.querySelectorAll("img"))
    image.replaceWith(image.alt);
  for (const box of fragment.querySelectorAll("input"))
    box.replaceWith(box.checked ? "☑" : "☐");
  for (const node of fragment.querySelectorAll("*"))
    for (const { name } of [...node.attributes])
      if (/^(?:data-|id$|class$)/.test(name)) node.removeAttribute(name);
  const host = document.createElement("div");
  host.append(fragment);
  return host.innerHTML;
}

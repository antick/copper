import { downloadBlob } from "../lib/download";
import { pictureData, withPictureData } from "../lib/picture-data";
import type { ExportFormat } from "./export-document";

/** Opens long code and callouts for a picture. Returns how to close them. */
function openAll(article: HTMLElement): () => void {
  const code = article.querySelectorAll(".reader-long-code:not([data-open])");
  const callouts = article.querySelectorAll<HTMLDetailsElement>(
    "details:not([open])",
  );
  const show = (open: boolean) => {
    for (const frame of code) frame.toggleAttribute("data-open", open);
    for (const callout of callouts) callout.open = open;
  };
  show(true);
  return () => show(false);
}

export async function share(
  action: string,
  article: HTMLElement,
  name: string,
  source: string,
  exportDocument?: (format: ExportFormat) => Promise<string>,
) {
  // The desktop app saves PDF and HTML through the same isolated export as the
  // editor's file menu, named after the note.
  if (exportDocument && (action === "Save PDF" || action === "Save HTML"))
    return exportDocument(action === "Save PDF" ? "pdf" : "html");
  if (action === "Save PDF") return window.print();
  const base = name.replace(/\.(md|markdown)$/i, "");
  const copy = article.cloneNode(true) as HTMLElement;
  // A copy is not loaded, so its pictures come from the ones on screen.
  const shown = article.querySelectorAll("img");
  copy.querySelectorAll("img").forEach((picture, index) => {
    if (!picture.src.startsWith("blob:")) return;
    const data = pictureData(shown[index]);
    if (data) picture.src = data;
    else picture.removeAttribute("src");
  });
  for (const answer of copy.querySelectorAll(".calc-answer"))
    answer.replaceWith(` = ${answer.textContent}`);
  for (const extra of copy.querySelectorAll(
    "button,.reader-lines,.diagram-problem[hidden],.diagram-source[hidden]",
  ))
    extra.remove();
  for (const picture of copy.querySelectorAll(".reader-picture"))
    picture.replaceWith(...picture.childNodes);
  for (const section of copy.querySelectorAll(".reader-section"))
    section.replaceWith(...section.childNodes);
  for (const img of copy.querySelectorAll("img")) {
    img.removeAttribute("data-local");
  }
  const html = copy.innerHTML;
  const plain = copy.textContent ?? "";
  switch (action) {
    case "Markdown":
      return navigator.clipboard.writeText(source);
    case "Plain text":
      return navigator.clipboard.writeText(plain);
    case "HTML":
      return navigator.clipboard.writeText(html);
    case "Rich text":
      return navigator.clipboard.write([
        new ClipboardItem({
          "text/html": new Blob([html], { type: "text/html" }),
          "text/plain": new Blob([plain], { type: "text/plain" }),
        }),
      ]);
    case "Save Markdown":
      return downloadBlob(name, new Blob([source], { type: "text/markdown" }));
    case "Save HTML":
      return downloadBlob(
        `${base}.html`,
        new Blob(
          [
            '<!doctype html><meta charset="utf-8"><style>body{max-width:46rem;margin:3rem auto;font:18px/1.65 system-ui}img{max-width:100%}pre{overflow:auto}table,td,th{border:1px solid #aaa}</style>',
            html,
          ],
          { type: "text/html" },
        ),
      );
    case "Print":
      return window.print();
    default: {
      const { toBlob } = await import("html-to-image");
      const { missing, restore } = withPictureData(article);
      const close = openAll(article);
      const blob = await toBlob(article, {
        backgroundColor:
          getComputedStyle(article).getPropertyValue("--editor-bg"),
        filter: (n) =>
          !missing.has(n) &&
          (n.nodeName !== "BUTTON" ||
            (n as Element).classList.contains("calc-answer")) &&
          !(n instanceof HTMLElement && n.classList.contains("diagram-tools")),
        pixelRatio: 1,
        skipFonts: true,
      }).finally(() => {
        close();
        restore();
      });
      if (!blob) throw Error("Image export failed");
      if (action === "Image")
        return navigator.clipboard.write([
          new ClipboardItem({ "image/png": blob }),
        ]);
      downloadBlob(`${base}.png`, blob);
    }
  }
}

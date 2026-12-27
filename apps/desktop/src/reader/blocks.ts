/** Adds controls to the pictures, code and diagrams of a rendered document. */

import {
  drawDiagram,
  onThemeChange,
  themeColors,
} from "@/features/diagrams/diagram";
import { isColorText } from "../../shared/color-text";
import { tagPlaces } from "../../shared/tags";

/** Turns tags in the text into links. Code and links stay as they are. */
export function linkTags(root: DocumentFragment | HTMLElement) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const texts: Text[] = [];
  while (walker.nextNode()) {
    const text = walker.currentNode as Text;
    if (
      text.data.includes("#") &&
      !text.parentElement?.closest(
        "a, code, pre, button, .katex, .note-embed, .copper-drawn-view",
      )
    )
      texts.push(text);
  }
  for (const text of texts) {
    const before = text.previousSibling?.textContent?.at(-1) ?? "";
    for (const { tag, from, to } of tagPlaces(text.data).reverse()) {
      // A tag never continues a word that ends in the element before it.
      if (from === 1 && /\S/.test(before)) continue;
      const rest = text.splitText(to);
      const link = document.createElement("a");
      link.className = "reader-tag";
      link.dataset.tag = tag;
      link.href = "#";
      link.textContent = `#${tag}`;
      text.splitText(from - 1).remove();
      rest.before(link);
    }
  }
}

function control(label: string, name: string, run: () => void) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  button.setAttribute("aria-label", name);
  button.onclick = run;
  return button;
}

/** Puts a loaded picture on the clipboard. Other types are drawn as PNG. */
export async function copyPicture(image: HTMLImageElement) {
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const context = canvas.getContext("2d");
  if (!context || !canvas.width)
    throw new Error("This picture can’t be copied.");
  context.drawImage(image, 0, 0);
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/png"),
  );
  if (!blob) throw new Error("This picture can’t be copied.");
  await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
}

export function pictureControls(
  image: HTMLImageElement,
  report: (message: string) => void,
) {
  if (image.parentElement?.classList.contains("reader-picture")) return;
  const frame = document.createElement("span");
  frame.className = "reader-picture";
  image.replaceWith(frame);
  frame.append(
    image,
    control("Copy", `Copy picture ${image.alt}`.trim(), () => {
      copyPicture(image)
        .then(() => report("Picture copied"))
        .catch((cause: unknown) =>
          report(cause instanceof Error ? cause.message : String(cause)),
        );
    }),
  );
}

export function codeControls(code: Element, report: (message: string) => void) {
  const text = code.textContent ?? "";
  code.before(
    control("Copy", "Copy code", () => {
      navigator.clipboard
        .writeText(text)
        .then(() => report("Code copied"))
        .catch((cause: unknown) => report(String(cause)));
    }),
  );
  const lines = document.createElement("span");
  lines.className = "reader-lines";
  lines.setAttribute("aria-hidden", "true");
  lines.textContent = text
    .replace(/\n$/, "")
    .split("\n")
    .map((_, index) => index + 1)
    .join("\n");
  code.before(lines);
}

const LONG_CODE_LINES = 30;

/** Closes long code to its first lines, with a button for the rest. */
export function shortenCode(pre: HTMLElement) {
  const count = (pre.querySelector("code")?.textContent ?? "")
    .replace(/\n$/, "")
    .split("\n").length;
  if (count <= LONG_CODE_LINES) return;
  const frame = document.createElement("div");
  frame.className = "reader-long-code";
  const button = document.createElement("button");
  button.type = "button";
  const show = (open: boolean) => {
    frame.toggleAttribute("data-open", open);
    button.textContent = open ? "Show less" : `Show all ${count} lines`;
    button.setAttribute("aria-expanded", String(open));
  };
  button.onclick = () => {
    const open = !frame.hasAttribute("data-open");
    show(open);
    if (!open) frame.scrollIntoView({ block: "nearest" });
  };
  show(false);
  pre.replaceWith(frame);
  frame.append(pre, button);
}

/** Opens closed callouts and long code around something to look at. */
export function openAround(node: Element) {
  for (let at: Element | null = node; at; at = at.parentElement) {
    if (at instanceof HTMLDetailsElement) at.open = true;
    if (at.matches(".reader-long-code:not([data-open])"))
      at.querySelector<HTMLElement>(":scope > button")?.click();
  }
}

/** Shows the color that inline code such as `#8c4a2f` names. */
export function colorCode(root: ParentNode) {
  for (const code of root.querySelectorAll<HTMLElement>(":not(pre) > code")) {
    const text = code.textContent ?? "";
    if (!isColorText(text) || code.querySelector(".color-swatch")) continue;
    const swatch = document.createElement("span");
    swatch.className = "color-swatch";
    swatch.style.background = text.trim();
    code.prepend(swatch);
  }
}

/** Lets people copy the answers of a calculation. */
export function calcControls(
  root: ParentNode,
  report: (message: string) => void,
) {
  const copy = (text: string, said: string) => () => {
    navigator.clipboard
      .writeText(text)
      .then(() => report(said))
      .catch((cause: unknown) => report(String(cause)));
  };
  for (const block of root.querySelectorAll<HTMLElement>(".calc-block")) {
    const answers = [...block.querySelectorAll(".calc-answer")];
    for (const answer of answers) {
      const text = answer.textContent ?? "";
      const button = control(
        text,
        `Copy answer ${text}`,
        copy(text, `Copied ${text}`),
      );
      button.className = "calc-answer";
      answer.replaceWith(button);
    }
    if (!answers.length) continue;
    const all = control(
      "Copy with answers",
      "Copy with answers",
      copy(block.dataset.copy ?? "", "Copied with answers"),
    );
    all.className = "calc-copy";
    block.append(all);
  }
}

/** Sent when a diagram takes the place of its code, or the other way round. */
export const DIAGRAM_SWITCHED = "copper:diagram-switched";

/** Replaces Mermaid code with its drawing. Returns how to stop following the theme. */
export function diagramBlock(
  code: Element,
  report: (message: string) => void,
): () => void {
  const pre = code.parentElement;
  const source = code.textContent ?? "";
  if (!pre) return () => undefined;
  const figure = document.createElement("figure");
  figure.className = "diagram";
  // The place in the note is looked up by these lines.
  for (const name of ["sourceStart", "sourceEnd"])
    if (pre.dataset[name]) figure.dataset[name] = pre.dataset[name];
  const problem = document.createElement("p");
  problem.className = "diagram-problem";
  problem.hidden = true;
  const image = document.createElement("img");
  image.alt = `Diagram: ${source.trim()}`;
  image.hidden = true;
  let showCode = false;
  let drawn = false;
  const show = () => {
    const before = pre.hidden;
    image.hidden = showCode || !drawn;
    pre.hidden = !image.hidden;
    if (pre.hidden !== before)
      figure.dispatchEvent(new Event(DIAGRAM_SWITCHED, { bubbles: true }));
    toggle.textContent = showCode ? "Show diagram" : "Show code";
    toggle.hidden = !drawn;
  };
  const toggle = control("Show code", "Switch between diagram and code", () => {
    showCode = !showCode;
    show();
  });
  toggle.removeAttribute("aria-label");
  const tools = document.createElement("div");
  tools.className = "diagram-tools";
  tools.append(
    control("Copy code", "Copy the code of this diagram", () => {
      navigator.clipboard
        .writeText(source)
        .then(() => report("Diagram code copied"))
        .catch((cause: unknown) => report(String(cause)));
    }),
    toggle,
  );
  pre.replaceWith(figure);
  pre.classList.add("diagram-source");
  figure.append(tools, problem, image, pre);
  let live = true;
  const draw = () =>
    void drawDiagram(source, themeColors()).then(
      (url) => {
        if (!live) return;
        drawn = true;
        problem.hidden = true;
        image.src = url;
        show();
      },
      (cause: Error) => {
        if (!live) return;
        drawn = false;
        problem.textContent = `Can’t draw this diagram. ${cause.message}`;
        problem.hidden = false;
        show();
      },
    );
  show();
  draw();
  const stop = onThemeChange(draw);
  return () => {
    live = false;
    stop();
  };
}

/** Fades the side of a block that has more to scroll to. */
export function fadeWideBlocks(root: HTMLElement): () => void {
  const blocks = [
    ...root.querySelectorAll<HTMLElement>("table,pre,.katex-display"),
  ];
  const update = (block: HTMLElement) => {
    const more = block.scrollWidth - block.clientWidth;
    const wide = more > 1;
    block.toggleAttribute("data-fade-start", wide && block.scrollLeft > 1);
    block.toggleAttribute("data-fade-end", wide && block.scrollLeft < more - 1);
    // The arrow keys can scroll what has the focus.
    if (wide) block.tabIndex = 0;
    else if (block.tabIndex === 0) block.removeAttribute("tabindex");
  };
  const scrolled = (event: Event) => update(event.currentTarget as HTMLElement);
  for (const block of blocks) {
    update(block);
    block.addEventListener("scroll", scrolled, { passive: true });
  }
  const observer =
    typeof ResizeObserver === "undefined"
      ? undefined
      : new ResizeObserver((entries) => {
          for (const { target } of entries) update(target as HTMLElement);
        });
  for (const block of blocks) observer?.observe(block);
  return () => {
    observer?.disconnect();
    for (const block of blocks) block.removeEventListener("scroll", scrolled);
  };
}

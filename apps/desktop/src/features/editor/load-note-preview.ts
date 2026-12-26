import type { LinkPreview } from "@/features/editor/extensions/link-previews";
import { notePart } from "@/features/embeds/note-part";
import { copper } from "@/lib/copper";
import { fileStem } from "@/lib/paths";
import {
  headingResolver,
  markdownHeadings,
  renderedHeading,
} from "./heading-resolver";

/** Enough text to fill the preview, so long notes stay quick to show. */
const MAX_CHARACTERS = 2_400;

/** The start of a note, or of the section a link names. */
export async function loadNotePreview(
  vaultId: string,
  path: string,
  heading = "",
): Promise<LinkPreview> {
  const { values, body } = await copper.properties.read(vaultId, path);
  // The renderer brings the math and code highlighters with it.
  const { renderDocument } = await import("@/reader/render");
  const limit = MAX_CHARACTERS * 4;
  // A paragraph is looked up in the whole note, wherever it is.
  const paragraph =
    heading.startsWith("^") && body.length > limit
      ? notePart(body, heading)
      : null;
  let excerpt = paragraph ?? body.slice(0, limit);
  let originalTitle: string | undefined;
  let positioned = false;
  if (paragraph !== null) positioned = true;
  else if (heading && body.length > limit) {
    const source = body.replace(/\r\n?/g, "\n");
    const headings = markdownHeadings(source);
    const target = headingResolver(headings)(heading);
    if (target && !target.title) {
      if (headings[0]?.title) originalTitle = headings[0].label.trim();
      // Start at the exact occurrence. Re-numbering a slice would lose its ID.
      let start = 0;
      for (let i = 0; i < target.line; i++)
        start = source.indexOf("\n", start) + 1;
      excerpt = source.slice(start, start + limit);
      positioned = true;
    }
  }
  const { fragment } = renderDocument(excerpt, {
    dropCap: false,
  });
  let title =
    typeof values.title === "string" && values.title
      ? values.title
      : originalTitle || fileStem(path);
  const first = fragment.firstElementChild;
  const titleHeading =
    !positioned && first?.matches("h1:not([data-board-column])") ? first : null;
  if (titleHeading && !(typeof values.title === "string" && values.title))
    title = titleHeading.textContent?.trim() || title;
  if (heading && !positioned) {
    const start = heading.startsWith("^")
      ? [...fragment.querySelectorAll<HTMLElement>("[data-block]")].find(
          (block) => block.dataset.block === heading.slice(1),
        )
      : renderedHeading(
          fragment.querySelectorAll<HTMLElement>("h1,h2,h3,h4,h5,h6"),
          heading,
        );
    // Keep the ancestors of nested headings while trimming preceding content.
    for (let node = start; node; node = node.parentElement ?? undefined) {
      while (node.previousSibling) node.previousSibling.remove();
    }
  }
  titleHeading?.remove();
  let length = 0;
  for (const node of [...fragment.children]) {
    if (length > MAX_CHARACTERS) node.remove();
    length += node.textContent?.length ?? 0;
  }
  // The preview is only text: nothing loads, runs or takes the focus.
  for (const image of fragment.querySelectorAll("img")) image.remove();
  for (const link of fragment.querySelectorAll("a[href]"))
    link.removeAttribute("href");
  for (const node of fragment.querySelectorAll("[id]"))
    node.removeAttribute("id");
  if (!fragment.textContent?.trim())
    fragment.replaceChildren("This note is empty.");
  return {
    vaultId,
    path,
    heading,
    title,
    folder: path.split("/").slice(0, -1).join("/"),
    body: fragment,
  };
}

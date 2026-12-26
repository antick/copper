import type { LinkPreview } from "@/features/editor/extensions/link-previews";
import { copper } from "@/lib/copper";
import { fileStem } from "@/lib/paths";

/** Enough text to fill the preview, so long notes stay quick to show. */
const MAX_CHARACTERS = 2_400;

const plain = (text: string) =>
  text
    .toLowerCase()
    .replace(/[\s-]+/g, " ")
    .trim();

/** The start of a note, or of the section a link names. */
export async function loadNotePreview(
  vaultId: string,
  path: string,
  heading = "",
): Promise<LinkPreview> {
  const { values, body } = await copper.properties.read(vaultId, path);
  // The renderer brings the math and code highlighters with it.
  const { renderDocument } = await import("@/reader/render");
  const { fragment } = renderDocument(body.slice(0, MAX_CHARACTERS * 4), {
    dropCap: false,
  });
  let title =
    typeof values.title === "string" && values.title
      ? values.title
      : fileStem(path);
  const first = fragment.firstElementChild;
  if (first?.tagName === "H1") {
    if (typeof values.title !== "string" || !values.title)
      title = first.textContent?.trim() || title;
    first.remove();
  }
  if (heading) {
    const start = [...fragment.children].find(
      (node) =>
        /^H[1-6]$/.test(node.tagName) &&
        plain(node.textContent ?? "") === plain(heading),
    );
    if (start)
      while (fragment.firstChild && fragment.firstChild !== start)
        fragment.firstChild.remove();
  }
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

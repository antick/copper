import { Readability } from "@mozilla/readability";
import {
  htmlToMarkdown,
  imageTarget,
} from "@/features/editor/extensions/html-to-markdown";
import { safeExternalUrl } from "@/lib/safe-url";
import { CLIP_NOTE } from "../../../shared/reading-list";
import type { WebClip, WebPage } from "../../../shared/web-clip";

/** Far more than an article has. Larger pages would freeze the window. */
const MAX_ELEMENTS = 60_000;

const absolute = (value: string | null | undefined, base: string) => {
  try {
    return value
      ? safeExternalUrl(new URL(value.trim(), base).href)
      : undefined;
  } catch {
    return undefined;
  }
};

/** The largest picture of a srcset, which lists them with their widths. */
function fromSrcset(value: string | null | undefined): string | undefined {
  const size = (item: string) => Number.parseFloat(item.split(/\s+/)[1] ?? "1");
  return (value ?? "")
    .split(/,\s+/)
    .map((item) => item.trim())
    .filter(Boolean)
    .sort((a, b) => size(b) - size(a))[0]
    ?.split(/\s+/)[0];
}

/** Gives links and pictures full addresses, also ones that load later. */
function resolveAddresses(document: Document, url: string) {
  const base =
    absolute(document.querySelector("base[href]")?.getAttribute("href"), url) ??
    url;
  for (const link of document.querySelectorAll("a[href]")) {
    const href = link.getAttribute("href") ?? "";
    const full = absolute(href, base);
    // A link to a place on the same page is only text in a note.
    if (href.startsWith("#") || !full) link.removeAttribute("href");
    else link.setAttribute("href", full);
  }
  for (const image of document.querySelectorAll("img")) {
    const full = [
      image.getAttribute("data-src"),
      image.getAttribute("data-original"),
      image.getAttribute("data-lazy-src"),
      image.getAttribute("src"),
      fromSrcset(
        image.getAttribute("srcset") ??
          image.getAttribute("data-srcset") ??
          image
            .closest("picture")
            ?.querySelector("source")
            ?.getAttribute("srcset"),
      ),
    ]
      .map((value) => (value?.startsWith("data:") ? undefined : value))
      .map((value) => absolute(value, base))
      .find(Boolean);
    for (const name of ["srcset", "data-src", "data-srcset"])
      image.removeAttribute(name);
    if (full) image.setAttribute("src", full);
    else image.remove();
  }
}

/** A picture that links to a larger copy or its own page is only a picture. */
function unwrapPictures(document: Document) {
  for (const link of document.querySelectorAll("a"))
    if (link.querySelector("img") && !link.textContent?.trim())
      link.replaceWith(...link.childNodes);
}

const oneLine = (text: string | null | undefined) =>
  (text ?? "").replace(/\s+/g, " ").trim();

function frontmatter(values: Record<string, string>): string {
  const lines = Object.entries(values)
    .filter(([, value]) => value)
    // JSON strings are YAML strings, so a page can't add properties.
    .map(([key, value]) =>
      key === "type" || key === "clipped" || key === "reading"
        ? `${key}: ${value}`
        : `${key}: ${JSON.stringify(value)}`,
    );
  return `---\n${lines.join("\n")}\n---\n`;
}

/**
 * The article of a web page as a note. The page is parsed without running its
 * scripts or loading anything from it.
 */
export function clipPage(
  page: WebPage,
  clipped: string,
): Pick<WebClip, "title" | "contents" | "pictures"> {
  const host = new URL(page.url).hostname.replace(/^www\./, "");
  let title = "";
  let author = "";
  let body = page.body.trim();
  let pictures: WebClip["pictures"] = [];
  if (page.html) {
    const document = new DOMParser().parseFromString(page.body, "text/html");
    resolveAddresses(document, page.url);
    unwrapPictures(document);
    let article: ReturnType<Readability["parse"]> = null;
    try {
      article = new Readability(document, {
        maxElemsToParse: MAX_ELEMENTS,
      }).parse();
    } catch {
      throw new Error("The page is too large to clip");
    }
    if (!article?.content || !article.textContent?.trim())
      throw new Error(
        "Copper found no article on this page. It may need a sign-in, or load its text with scripts.",
      );
    title = oneLine(article.title);
    author = oneLine(article.byline).slice(0, 200);
    body = htmlToMarkdown(article.content) ?? article.textContent.trim();
    const content = new DOMParser().parseFromString(
      article.content,
      "text/html",
    );
    const addresses = new Set(
      [...content.querySelectorAll("img")].flatMap(
        (image) => safeExternalUrl(image.getAttribute("src") ?? "") ?? [],
      ),
    );
    pictures = [...addresses].map((url) => ({
      url,
      target: imageTarget(url),
    }));
  }
  title ||= host;
  return {
    title,
    contents: `${frontmatter({ type: CLIP_NOTE, source: page.url, clipped, author, reading: "unread" })}\n# ${title}\n\n${body}\n`,
    pictures,
  };
}

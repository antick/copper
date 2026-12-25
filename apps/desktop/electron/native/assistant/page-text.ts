import { CopperError } from "../errors";
import { downloadPage, type PageOptions } from "../web-fetch";

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  mdash: "-",
  ndash: "-",
  hellip: "...",
  rsquo: "'",
  lsquo: "'",
  rdquo: '"',
  ldquo: '"',
};

function decodeEntities(text: string): string {
  return text.replace(/&(#x?[\da-f]+|\w+);/gi, (whole, name: string) => {
    if (name[0] !== "#") return ENTITIES[name.toLowerCase()] ?? whole;
    const code = /^#x/i.test(name)
      ? Number.parseInt(name.slice(2), 16)
      : Number(name.slice(1));
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
}

const SKIPPED = new Set([
  "script",
  "style",
  "noscript",
  "template",
  "svg",
  "nav",
  "footer",
  // Not forms themselves: some sites put the whole page in one.
  "select",
  "textarea",
  "button",
]);
const BREAKS =
  /^(br|\/(p|div|li|ul|ol|h[1-6]|tr|table|section|article|header|main|blockquote))$/;

/**
 * Readable text of an HTML page. The result is sent to a model, never shown.
 * It reads the page once from start to end, because a page can be written to
 * make repeated searching take minutes.
 */
export function htmlToText(html: string): { title: string; text: string } {
  // Only A to Z: lowering other letters, such as İ, can change the length.
  const lower = html.replace(/[A-Z]+/g, (letters) => letters.toLowerCase());
  // Closing tags that don't occur again, so they are searched for only once.
  const missing = new Set<string>();
  const closing = (name: string, from: number): number => {
    if (missing.has(name)) return -1;
    let at = lower.indexOf(`</${name}`, from);
    // `</nav-item>` does not close `<nav>`.
    while (at >= 0 && /[a-z\d-]/.test(lower[at + name.length + 2] ?? ""))
      at = lower.indexOf(`</${name}`, at + 1);
    if (at < 0) missing.add(name);
    return at;
  };
  const text: string[] = [];
  let title = "";
  let at = 0;
  while (at < html.length) {
    const open = html.indexOf("<", at);
    if (open < 0) {
      text.push(html.slice(at));
      break;
    }
    text.push(html.slice(at, open));
    if (html.startsWith("<!--", open)) {
      const end = html.indexOf("-->", open + 4);
      if (end < 0) break;
      at = end + 3;
      continue;
    }
    const end = html.indexOf(">", open);
    if (end < 0) break;
    const name =
      /^\/?[a-z][a-z\d-]*/.exec(lower.slice(open + 1, open + 20))?.[0] ?? "";
    at = end + 1;
    if (name === "title" || SKIPPED.has(name)) {
      const close = closing(name, at);
      if (close >= 0) {
        if (name === "title") title ||= html.slice(at, close);
        at = close;
        continue;
      }
    }
    text.push(BREAKS.test(name) ? "\n" : " ");
  }
  return {
    title: decodeEntities(title).replace(/\s+/g, " ").trim(),
    text: decodeEntities(text.join(""))
      .split("\n")
      .map((line) => line.replace(/\s+/g, " ").trim())
      .filter(Boolean)
      .join("\n"),
  };
}

/** Downloads a public web page and returns its text. */
export async function fetchPageText(
  address: string,
  options: PageOptions = {},
): Promise<{ url: string; title: string; text: string }> {
  const { url, html, body } = await downloadPage(address, options);
  const page = html ? htmlToText(body) : { title: "", text: body.trim() };
  if (page.text.length < 40)
    throw CopperError.io("The page has no readable text");
  return { url, ...page };
}

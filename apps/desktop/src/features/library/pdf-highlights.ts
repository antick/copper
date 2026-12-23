/**
 * Highlights live only in a PDF's companion note, as Markdown:
 *
 *     > quoted text
 *     > [p. 3](paper.pdf#page=3)
 *
 *     Optional comment.
 *
 * `&n=2` after the page marks the second occurrence of the text on that page.
 */

export interface PdfHighlight {
  quote: string;
  page: number;
  /** One-based occurrence of the quote on its page. */
  occurrence: number;
}

export const HIGHLIGHTS_HEADING = "## Highlights";

function dirname(path: string): string {
  const index = path.lastIndexOf("/");
  return index < 0 ? "" : path.slice(0, index);
}

function segments(path: string): string[] {
  return path.split("/").filter((part) => part && part !== ".");
}

/** Resolves `target` against a folder, or null when it leaves the Vault. */
export function resolveVaultPath(
  folder: string,
  target: string,
): string | null {
  const parts = segments(folder);
  for (const part of segments(target)) {
    if (part === "..") {
      if (parts.length === 0) return null;
      parts.pop();
    } else parts.push(part);
  }
  return parts.join("/");
}

/** Relative path from a note to a file, for a Markdown link. */
export function relativePath(fromNote: string, to: string): string {
  const from = segments(dirname(fromNote));
  const target = segments(to);
  let common = 0;
  while (
    common < from.length &&
    common < target.length - 1 &&
    from[common] === target[common]
  ) {
    common += 1;
  }
  return [...from.slice(common).map(() => ".."), ...target.slice(common)].join(
    "/",
  );
}

/** Encodes a path for a Markdown link target without angle brackets. */
export function linkTarget(path: string): string {
  return encodeURI(path).replace(/[()]/g, (character) =>
    character === "(" ? "%28" : "%29",
  );
}

/** Collapses whitespace so a quote fits on one Markdown line. */
export function normalizeQuote(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

export function formatHighlight(
  highlight: PdfHighlight,
  notePath: string,
  pdfPath: string,
  comment?: string,
): string {
  const fragment = `page=${highlight.page}${
    highlight.occurrence > 1 ? `&n=${highlight.occurrence}` : ""
  }`;
  const target = linkTarget(relativePath(notePath, pdfPath));
  const lines = [
    `> ${normalizeQuote(highlight.quote)}`,
    `> [p. ${highlight.page}](${target}#${fragment})`,
  ];
  const note = comment?.trim();
  return note ? `${lines.join("\n")}\n\n${note}` : lines.join("\n");
}

/**
 * Appends a highlight block at the end of the Highlights section, creating
 * the heading at the end of the note when it is missing.
 */
export function addHighlightToNote(markdown: string, block: string): string {
  const lines = markdown.split("\n");
  const start = lines.findIndex((line) => /^##\s+Highlights\s*$/.test(line));
  if (start < 0) {
    const body = markdown.trimEnd();
    return `${body}${body ? "\n\n" : ""}${HIGHLIGHTS_HEADING}\n\n${block}\n`;
  }
  let end = lines.length;
  for (let index = start + 1; index < lines.length; index += 1) {
    if (/^#{1,2}\s/.test(lines[index] ?? "")) {
      end = index;
      break;
    }
  }
  const section = lines.slice(0, end).join("\n").trimEnd();
  const rest = lines.slice(end).join("\n");
  return rest
    ? `${section}\n\n${block}\n\n${rest}`
    : `${section}\n\n${block}\n`;
}

const PAGE_LINK = /\[[^\]]*\]\(<?([^)\s>]+)>?\)/;

/** Highlights in a companion note that point at `pdfPath`. */
export function parseHighlights(
  markdown: string,
  notePath: string,
  pdfPath: string,
): PdfHighlight[] {
  const highlights: PdfHighlight[] = [];
  const lines = markdown.split("\n");
  const folder = dirname(notePath);
  for (let index = 0; index < lines.length; ) {
    if (!/^\s{0,3}>/.test(lines[index] ?? "")) {
      index += 1;
      continue;
    }
    const block: string[] = [];
    while (index < lines.length && /^\s{0,3}>/.test(lines[index] ?? "")) {
      block.push((lines[index] ?? "").replace(/^\s{0,3}>\s?/, ""));
      index += 1;
    }
    const quote: string[] = [];
    let found: { page: number; occurrence: number } | null = null;
    for (const line of block) {
      const match = PAGE_LINK.exec(line);
      const target = match?.[1];
      const hash = target?.indexOf("#") ?? -1;
      if (target && hash > 0 && !found) {
        let file: string;
        try {
          file = decodeURI(target.slice(0, hash));
        } catch {
          file = target.slice(0, hash);
        }
        const params = new URLSearchParams(target.slice(hash + 1));
        const page = Number(params.get("page"));
        if (
          resolveVaultPath(folder, file) === pdfPath &&
          Number.isInteger(page) &&
          page > 0
        ) {
          const occurrence = Number(params.get("n") ?? 1);
          found = {
            page,
            occurrence:
              Number.isInteger(occurrence) && occurrence > 0 ? occurrence : 1,
          };
          continue;
        }
      }
      quote.push(line);
    }
    const text = normalizeQuote(quote.join(" "));
    if (found && text) highlights.push({ quote: text, ...found });
  }
  return highlights;
}

interface StrippedText {
  text: string;
  /** Raw offset of each kept character. */
  offsets: number[];
}

function strip(raw: string): StrippedText {
  const offsets: number[] = [];
  let text = "";
  for (let index = 0; index < raw.length; index += 1) {
    const character = raw[index] ?? "";
    if (/\s/.test(character)) continue;
    text += character;
    offsets.push(index);
  }
  return { text, offsets };
}

function occurrences(haystack: string, needle: string): number[] {
  const starts: number[] = [];
  if (!needle) return starts;
  for (
    let at = haystack.indexOf(needle);
    at >= 0;
    at = haystack.indexOf(needle, at + 1)
  ) {
    starts.push(at);
  }
  return starts;
}

/**
 * Finds the given occurrence of a quote in page text, ignoring whitespace,
 * and returns raw offsets into `pageText`.
 */
export function findQuote(
  pageText: string,
  quote: string,
  occurrence = 1,
): { start: number; end: number } | null {
  const page = strip(pageText);
  const needle = strip(quote).text;
  const start = occurrences(page.text, needle)[occurrence - 1];
  if (start === undefined) return null;
  const first = page.offsets[start];
  const last = page.offsets[start + needle.length - 1];
  if (first === undefined || last === undefined) return null;
  return { start: first, end: last + 1 };
}

/** Which occurrence of a quote starts nearest to a raw offset. */
export function occurrenceAt(
  pageText: string,
  quote: string,
  rawStart: number,
): number {
  const page = strip(pageText);
  const starts = occurrences(page.text, strip(quote).text);
  if (starts.length === 0) return 1;
  let best = 0;
  let distance = Number.POSITIVE_INFINITY;
  starts.forEach((start, index) => {
    const gap = Math.abs((page.offsets[start] ?? 0) - rawStart);
    if (gap < distance) {
      best = index;
      distance = gap;
    }
  });
  return best + 1;
}

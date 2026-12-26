import type { PDFDocumentProxy } from "pdfjs-dist";

export interface Chapter {
  title: string;
  level: number;
  /** Null when the entry leads to no page. */
  page: number | null;
  /** Where on the page it starts, for the viewer. */
  target: string | unknown[] | null;
}

type Outline = Awaited<ReturnType<PDFDocumentProxy["getOutline"]>>;

/** Damaged files can hold an endless tree. */
const MAX_CHAPTERS = 2_000;

/** The contents that a PDF brings, in reading order. */
export async function pdfContents(pdf: PDFDocumentProxy): Promise<Chapter[]> {
  const chapters: Chapter[] = [];
  const pageOf = async (target: string | unknown[] | null) => {
    try {
      const place =
        typeof target === "string" ? await pdf.getDestination(target) : target;
      const [page] = place ?? [];
      if (typeof page === "number") return page + 1;
      return page
        ? (await pdf.getPageIndex(
            page as Parameters<typeof pdf.getPageIndex>[0],
          )) + 1
        : null;
    } catch {
      return null;
    }
  };
  async function walk(items: Outline, level: number) {
    for (const item of items ?? []) {
      if (chapters.length >= MAX_CHAPTERS) return;
      const target = item.dest ?? null;
      chapters.push({
        title: item.title.replace(/\s+/g, " ").trim() || "Untitled",
        level,
        page: await pageOf(target),
        target,
      });
      await walk(item.items, level + 1);
    }
  }
  await walk(await pdf.getOutline(), 0);
  return chapters;
}

/** The chapter that a page belongs to: the last one that starts by then. */
export function currentChapter(
  chapters: readonly Chapter[],
  page: number,
): number {
  let found = -1;
  chapters.forEach((chapter, index) => {
    if (chapter.page === null || chapter.page > page) return;
    if (found < 0 || chapter.page >= (chapters[found].page ?? 0)) found = index;
  });
  return found;
}

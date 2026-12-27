import {
  AlignmentType,
  BorderStyle,
  Document,
  ExternalHyperlink,
  HeadingLevel,
  ImageRun,
  type IParagraphOptions,
  type IRunOptions,
  LevelFormat,
  Packer,
  PageBreak,
  Paragraph,
  type ParagraphChild,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from "docx";
import { pictureData } from "@/lib/picture-data";
import type { ExportLook } from "@/reader/export-document";

const HEADINGS = {
  H1: HeadingLevel.HEADING_1,
  H2: HeadingLevel.HEADING_2,
  H3: HeadingLevel.HEADING_3,
  H4: HeadingLevel.HEADING_4,
  H5: HeadingLevel.HEADING_5,
  H6: HeadingLevel.HEADING_6,
} as Record<string, (typeof HeadingLevel)[keyof typeof HeadingLevel]>;
const MOST_WIDTH = 600;
const LEVELS = 9;
/** Half points, and twentieths of a point for spaces. */
const LOOKS = {
  page: { font: "Calibri", size: 22, line: 300, after: 160, indent: 0 },
  manuscript: {
    font: "Courier New",
    size: 24,
    line: 480,
    after: 0,
    indent: 720,
  },
  book: { font: "Georgia", size: 22, line: 320, after: 0, indent: 360 },
} as const;

type Style = Pick<
  IRunOptions,
  | "bold"
  | "italics"
  | "strike"
  | "font"
  | "superScript"
  | "subScript"
  | "shading"
  | "style"
>;
interface Place {
  /** Depth in lists and quotes. */
  list?: { reference: string; instance: number; level: number };
  quote?: number;
  bold?: boolean;
}

/** Turns rendered notes into a Word document with real headings and lists. */
export async function buildDocx(
  title: string,
  articles: readonly HTMLElement[],
  look: ExportLook = "page",
): Promise<Uint8Array> {
  let lists = 0;
  /** Numbered lists that start at another number, by the name of their form. */
  const starts = new Map<string, { level: number; start: number }>();
  const form = LOOKS[look];
  const plain = (place: Place): Partial<IParagraphOptions> => ({
    ...(place.list ? { numbering: place.list } : {}),
    ...(place.quote ? { indent: { left: 400 * place.quote } } : {}),
  });

  async function picture(image: HTMLImageElement): Promise<ParagraphChild[]> {
    const alt = image.alt || "Picture";
    const loaded = new Image();
    loaded.src = image.getAttribute("src") ?? "";
    if (!loaded.src.startsWith("data:")) return [new TextRun(alt)];
    try {
      await loaded.decode();
    } catch {
      return [new TextRun(alt)];
    }
    const [, known, encoded] =
      /^data:image\/(png|jpeg|gif);base64,(.+)$/.exec(loaded.src) ?? [];
    let data: string | undefined = encoded;
    if (!data) {
      // Word can't show the other kinds, so they are drawn as PNG.
      const canvas = document.createElement("canvas");
      canvas.width = loaded.naturalWidth || 800;
      canvas.height = loaded.naturalHeight || 600;
      canvas
        .getContext("2d")
        ?.drawImage(loaded, 0, 0, canvas.width, canvas.height);
      loaded.src = canvas.toDataURL("image/png");
      data = pictureData(loaded)?.split(",")[1];
    }
    if (!data) return [new TextRun(alt)];
    // A note can give a picture a width of its own.
    const wanted = Number(image.getAttribute("width")) || loaded.naturalWidth;
    const width = Math.min(MOST_WIDTH, wanted || MOST_WIDTH);
    const height = Math.round(
      (width * (loaded.naturalHeight || width)) /
        (loaded.naturalWidth || width),
    );
    return [
      new ImageRun({
        type: known === "jpeg" ? "jpg" : known === "gif" ? "gif" : "png",
        data: Uint8Array.from(atob(data), (char) => char.charCodeAt(0)),
        transformation: { width, height },
        altText: { name: alt, description: alt, title: alt },
      }),
    ];
  }

  async function inline(node: Node, style: Style): Promise<ParagraphChild[]> {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = (node.textContent ?? "").replace(/\s+/g, " ");
      return text ? [new TextRun({ ...style, text })] : [];
    }
    if (!(node instanceof Element)) return [];
    const inside = async (more: Style = {}) =>
      (
        await Promise.all(
          [...node.childNodes].map((child) =>
            inline(child, { ...style, ...more }),
          ),
        )
      ).flat();
    // A formula keeps its source, which Word can turn into an equation.
    const formula =
      node.tagName.toLowerCase() === "math"
        ? node.getAttribute("alttext")
        : null;
    if (formula) return [new TextRun({ ...style, text: formula })];
    switch (node.tagName) {
      case "STRONG":
      case "B":
        return inside({ bold: true });
      case "EM":
      case "I":
        return inside({ italics: true });
      case "S":
      case "DEL":
        return inside({ strike: true });
      case "CODE":
      case "KBD":
        return inside({ font: "Consolas" });
      case "MARK":
        return inside({ shading: { fill: "FFF2A8" } });
      case "SUP":
        return inside({ superScript: true });
      case "SUB":
        return inside({ subScript: true });
      case "BR":
        return [new TextRun({ break: 1 })];
      case "INPUT":
        return [
          new TextRun({
            ...style,
            text: node.hasAttribute("checked") ? "☑ " : "☐ ",
          }),
        ];
      case "IMG":
        return picture(node as HTMLImageElement);
      case "A": {
        const link = node.getAttribute("href") ?? "";
        return /^(https?|mailto):/i.test(link)
          ? [
              new ExternalHyperlink({
                link,
                children: await inside({ style: "Hyperlink" }),
              }),
            ]
          : inside();
      }
      default:
        return inside();
    }
  }

  const BLOCKS =
    "p,h1,h2,h3,h4,h5,h6,ul,ol,li,pre,blockquote,table,hr,div,section,article,nav,details,figure,dl,dt,dd";
  async function blocks(
    parent: Element,
    place: Place = {},
  ): Promise<(Paragraph | Table)[]> {
    const found: (Paragraph | Table)[] = [];
    let line: ParagraphChild[] = [];
    let first = true;
    const flush = () => {
      if (line.length)
        found.push(
          new Paragraph({
            // Only the first paragraph of a list item has its mark.
            ...plain(
              first || !place.list
                ? place
                : { quote: (place.quote ?? 0) + place.list.level + 1 },
            ),
            children: line,
          }),
        );
      if (line.length) first = false;
      line = [];
    };
    for (const node of parent.childNodes) {
      if (!(node instanceof Element) || !node.matches(BLOCKS)) {
        if (node.textContent?.trim() || node instanceof Element)
          line.push(...(await inline(node, { bold: place.bold })));
        continue;
      }
      if (node.tagName === "P") {
        flush();
        for (const child of node.childNodes)
          line.push(...(await inline(child, { bold: place.bold })));
        if (!place.list && !place.quote && form.indent && !place.bold) {
          if (line.length)
            found.push(
              new Paragraph({
                children: line,
                indent: { firstLine: form.indent },
                ...(look === "book" ? { alignment: AlignmentType.BOTH } : {}),
              }),
            );
          line = [];
        } else flush();
        continue;
      }
      flush();
      const heading = HEADINGS[node.tagName];
      if (heading) {
        found.push(
          new Paragraph({
            heading,
            children: await inline(node, {}),
            ...(look !== "page" && node.tagName === "H1"
              ? { alignment: AlignmentType.CENTER }
              : {}),
          }),
        );
      } else if (node.tagName === "UL" || node.tagName === "OL") {
        lists += 1;
        const level = Math.min(
          LEVELS - 1,
          place.list ? place.list.level + 1 : 0,
        );
        const start = Number(node.getAttribute("start") ?? 1);
        let reference = node.tagName;
        if (reference === "OL" && start !== 1 && start >= 0) {
          reference = `OL-${level}-${start}`;
          starts.set(reference, { level, start });
        }
        const list = { reference, instance: lists, level };
        for (const item of node.children)
          found.push(...(await blocks(item, { ...place, list })));
      } else if (node.tagName === "PRE") {
        const lines = (node.textContent ?? "").replace(/\n$/, "").split("\n");
        found.push(
          new Paragraph({
            ...plain({ quote: place.quote }),
            shading: { fill: "F4F2EE" },
            children: lines.map(
              (text, at) =>
                new TextRun({
                  text,
                  font: "Consolas",
                  size: 19,
                  ...(at ? { break: 1 } : {}),
                }),
            ),
          }),
        );
      } else if (node.tagName === "HR")
        found.push(
          new Paragraph({
            border: {
              bottom: { style: BorderStyle.SINGLE, size: 6, color: "C8C2B8" },
            },
          }),
        );
      else if (node.tagName === "TABLE") {
        const rows = [...node.querySelectorAll("tr")];
        if (rows.length)
          found.push(
            new Table({
              width: { size: 100, type: WidthType.PERCENTAGE },
              rows: await Promise.all(
                rows.map(
                  async (row) =>
                    new TableRow({
                      tableHeader: row.querySelector("th") !== null,
                      children: await Promise.all(
                        [...row.children].map(async (cell) => {
                          const children = await blocks(cell, {
                            bold: cell.tagName === "TH",
                          });
                          return new TableCell({
                            children: children.length
                              ? children
                              : [new Paragraph("")],
                          });
                        }),
                      ),
                    }),
                ),
              ),
            }),
          );
      } else
        found.push(
          ...(await blocks(node, {
            ...place,
            quote: (place.quote ?? 0) + (node.tagName === "BLOCKQUOTE" ? 1 : 0),
          })),
        );
      first = false;
    }
    flush();
    return found;
  }

  const children: (Paragraph | Table)[] = [];
  for (const [at, article] of articles.entries()) {
    if (at) children.push(new Paragraph({ children: [new PageBreak()] }));
    children.push(...(await blocks(article)));
  }
  const levels = (ordered: boolean, from?: { level: number; start: number }) =>
    Array.from({ length: LEVELS }, (_, level) => ({
      level,
      ...(from?.level === level ? { start: from.start } : {}),
      format: ordered ? LevelFormat.DECIMAL : LevelFormat.BULLET,
      text: ordered ? `%${level + 1}.` : ["•", "◦", "▪"][level % 3],
      alignment: AlignmentType.LEFT,
      style: {
        paragraph: { indent: { left: 500 * (level + 1), hanging: 300 } },
      },
    }));
  const file = new Document({
    title,
    creator: "",
    numbering: {
      config: [
        { reference: "UL", levels: levels(false) },
        { reference: "OL", levels: levels(true) },
        ...[...starts].map(([reference, from]) => ({
          reference,
          levels: levels(true, from),
        })),
      ],
    },
    styles: {
      default: {
        document: {
          run: { font: form.font, size: form.size },
          paragraph: { spacing: { line: form.line, after: form.after } },
        },
        ...Object.fromEntries(
          [36, 30, 26, 24, 22, 22].map((size, at) => [
            `heading${at + 1}`,
            {
              run: {
                font: form.font,
                size: look === "manuscript" ? form.size : size,
                bold: look !== "manuscript",
                color: "1F1D1A",
              },
              paragraph: { spacing: { before: 320, after: 140 } },
            },
          ]),
        ),
      },
    },
    sections: [{ children }],
  });
  return new Uint8Array(await Packer.toArrayBuffer(file));
}

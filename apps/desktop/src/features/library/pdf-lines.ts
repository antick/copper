/**
 * Finds the lines of a PDF page in the order people read them: down one column
 * and then the next. A PDF only knows where each piece of text is, so rows,
 * columns and text across the whole page are worked out from the places.
 */

/** A box on a page, as parts of its width and height from 0 to 1. */
export interface PdfLine {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

interface TextItem {
  str: string;
  dir: string;
  width: number;
  height: number;
  transform: number[];
  fontName: string;
}

export interface PageText {
  items: readonly object[];
  styles?: Record<string, { ascent?: number; descent?: number }>;
}

export interface PageShape {
  width: number;
  height: number;
  transform: readonly number[];
}

/** Text in one row can be this many times larger than the rest of it. */
const SAME_ROW_RATIO = 2.2;
/** A wider gap than this, in line heights, parts two columns. */
const COLUMN_GAP = 1.1;
/** Lines of a column are at least this part of the page. Table cells are not. */
const COLUMN_WIDTH = 0.15;

const heightOf = (box: Box) => box.bottom - box.top;
const middleOf = (box: Box) => (box.top + box.bottom) / 2;

function around(boxes: readonly Box[]): Box {
  return {
    left: Math.min(...boxes.map(({ left }) => left)),
    top: Math.min(...boxes.map(({ top }) => top)),
    right: Math.max(...boxes.map(({ right }) => right)),
    bottom: Math.max(...boxes.map(({ bottom }) => bottom)),
  };
}

/** Where a page's text is, in the units of `shape`. */
function textBoxes(text: PageText, shape: PageShape): Box[] {
  const [a, b, c, d, e, f] = shape.transform;
  const scale = Math.hypot(a, b);
  const boxes: Box[] = [];
  for (const item of text.items as TextItem[]) {
    if (!item.str?.trim() || !item.transform) continue;
    const [ia, ib, ic, id, ie, ig] = item.transform;
    const across = { x: a * ia + c * ib, y: b * ia + d * ib };
    // Text on its side, such as a stamp in the margin, is not a line to read.
    if (Math.abs(across.y) > Math.abs(across.x) * 0.1 || across.x <= 0)
      continue;
    const size = Math.hypot(a * ic + c * id, b * ic + d * id);
    const left = a * ie + c * ig + e;
    const base = b * ie + d * ig + f;
    const style = text.styles?.[item.fontName];
    const ascent = style?.ascent || 0.8;
    const descent = Math.abs(style?.descent || 0.2);
    if (!size) continue;
    boxes.push({
      left,
      top: base - size * Math.min(ascent, 1),
      right: left + item.width * scale,
      bottom: base + size * Math.min(descent, 0.4),
    });
  }
  return boxes;
}

/** Boxes that stand beside each other, top to bottom and left to right. */
function rowsOf(boxes: readonly Box[]): Box[][] {
  const rows: { anchor: Box; boxes: Box[] }[] = [];
  for (const box of [...boxes].sort((a, b) => middleOf(a) - middleOf(b))) {
    const row = rows.slice(-6).find(({ anchor }) => {
      const small = Math.min(heightOf(anchor), heightOf(box));
      const large = Math.max(heightOf(anchor), heightOf(box));
      const shared =
        Math.min(anchor.bottom, box.bottom) - Math.max(anchor.top, box.top);
      return shared >= small / 2 && large <= small * SAME_ROW_RATIO;
    });
    if (row) row.boxes.push(box);
    else rows.push({ anchor: box, boxes: [box] });
  }
  return rows.map((row) => row.boxes.sort((a, b) => a.left - b.left));
}

/** Joins the words of a row, but not the text of two columns. */
function joinWords(row: readonly Box[]): Box[] {
  const joined: Box[] = [];
  for (const box of row) {
    const last = joined.at(-1);
    const gap = last ? box.left - last.right : 0;
    if (last && gap <= Math.max(heightOf(last), heightOf(box)) * COLUMN_GAP)
      joined[joined.length - 1] = around([last, box]);
    else joined.push(box);
  }
  return joined;
}

const isWide = (box: Box, page: PageShape) =>
  box.right - box.left >= page.width * COLUMN_WIDTH;

/** The parts beside and across a place where a column may start. */
function partsAt(
  boxes: readonly Box[],
  x: number,
  slack: number,
  page: PageShape,
) {
  const left: Box[] = [];
  const right: Box[] = [];
  const across: Box[] = [];
  for (const box of boxes) {
    if (box.right <= x + slack) left.push(box);
    else if (box.left >= x - slack) right.push(box);
    else across.push(box);
  }
  // A page number between the columns belongs to neither of them.
  const end = Math.max(
    ...left.filter((box) => isWide(box, page)).map((box) => box.right),
  );
  const start = Math.min(
    ...right.filter((box) => isWide(box, page)).map((box) => box.left),
  );
  const inLeft = (box: Box) => box.right <= end + slack;
  const inRight = (box: Box) => box.left >= start - slack;
  return {
    left: left.filter(inLeft),
    right: right.filter(inRight),
    across: [
      ...across,
      ...left.filter((box) => !inLeft(box)),
      ...right.filter((box) => !inRight(box)),
    ],
  };
}

function looksLikeColumns(left: Box[], right: Box[], page: PageShape) {
  const wide = (boxes: Box[]) =>
    boxes.filter((box) => isWide(box, page)).length;
  const [a, b] = [wide(left), wide(right)];
  if (Math.max(a, b) < 3 || Math.min(a, b) < 1) return false;
  // Most cells of a table are short.
  if (a < left.length * 0.4 || b < right.length * 0.4) return false;
  const [one, two] = [around(left), around(right)];
  const shared = Math.min(one.bottom, two.bottom) - Math.max(one.top, two.top);
  return shared >= Math.min(heightOf(one), heightOf(two)) / 2;
}

function order(boxes: readonly Box[], page: PageShape, rtl: boolean): Box[] {
  if (!boxes.length) return [];
  const slack = page.width * 0.004;
  let best: ReturnType<typeof partsAt> | undefined;
  const tried = new Set<number>();
  for (const { left: x } of boxes) {
    const place = Math.round(x / slack);
    if (tried.has(place)) continue;
    tried.add(place);
    const parts = partsAt(boxes, x, slack, page);
    if (!looksLikeColumns(parts.left, parts.right, page)) continue;
    const size = ({ left, right }: typeof parts) =>
      Math.min(left.length, right.length);
    if (
      !best ||
      parts.across.length < best.across.length ||
      (parts.across.length === best.across.length && size(parts) > size(best))
    )
      best = parts;
  }
  // One column: everything in a row is one line, also the cells of a table.
  if (!best) return rowsOf(boxes).map(around);
  if (!best.across.length) {
    const [first, then] = rtl
      ? [best.right, best.left]
      : [best.left, best.right];
    return [...order(first, page, rtl), ...order(then, page, rtl)];
  }
  // A title or a figure across the page parts the columns above and below it.
  const across = new Set(best.across);
  const bands: { across: boolean; boxes: Box[] }[] = [];
  for (const box of [...boxes].sort((a, b) => middleOf(a) - middleOf(b))) {
    const whole = across.has(box);
    const band = bands.at(-1);
    if (band?.across === whole) band.boxes.push(box);
    else bands.push({ across: whole, boxes: [box] });
  }
  return bands.flatMap((band) => order(band.boxes, page, rtl));
}

/** The lines of a page in reading order. A scanned page has none. */
export function pageLines(text: PageText, page: PageShape): PdfLine[] {
  const boxes = textBoxes(text, page).filter(
    (box) =>
      box.right > 0 &&
      box.bottom > 0 &&
      box.left < page.width &&
      box.top < page.height,
  );
  const items = text.items as TextItem[];
  const rtl =
    items.filter(({ dir }) => dir === "rtl").length > items.length / 2;
  const parts = rowsOf(boxes).flatMap(joinWords);
  return order(parts, page, rtl).map((box) => {
    const left = Math.max(0, box.left / page.width);
    const top = Math.max(0, box.top / page.height);
    return {
      left,
      top,
      width: Math.min(1, box.right / page.width) - left,
      height: Math.min(1, box.bottom / page.height) - top,
    };
  });
}

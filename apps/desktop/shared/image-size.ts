/**
 * An image's width in a note, written after its text: `![Map|400](map.png)`.
 * Other apps that don't know it show the image at its own size. Inside a
 * table the bar is written as `\|`.
 */

export const MIN_IMAGE_WIDTH = 40;
export const MAX_IMAGE_WIDTH = 4000;

export function imageAlt(raw: string): { alt: string; width?: number } {
  const match = /^([\s\S]*?)\\?\|(\d{2,4})(?:x\d{1,4})?$/.exec(raw);
  const width = Number(match?.[2]);
  return match && width >= MIN_IMAGE_WIDTH && width <= MAX_IMAGE_WIDTH
    ? { alt: match[1], width }
    : { alt: raw };
}

/** Writes a width into an image's text, or takes it out without one. */
export function withImageWidth(
  raw: string,
  width: number | undefined,
  inTable = false,
): string {
  const { alt } = imageAlt(raw);
  if (width === undefined) return alt;
  const size = Math.round(
    Math.min(MAX_IMAGE_WIDTH, Math.max(MIN_IMAGE_WIDTH, width)),
  );
  return `${alt}${inTable ? "\\" : ""}|${size}`;
}

/** Colors of highlights. A link without a color is yellow. */
export const PDF_COLORS = ["yellow", "green", "blue", "pink"] as const;

export type PdfColor = (typeof PDF_COLORS)[number];

export const COLOR_NAMES: Record<PdfColor, string> = {
  yellow: "Yellow",
  green: "Green",
  blue: "Blue",
  pink: "Pink",
};

/** Text that is no color here means yellow, so any note can be read. */
export const pdfColor = (text: string | null | undefined): PdfColor =>
  PDF_COLORS.find((color) => color === text) ?? "yellow";

const KEY = "pdf-highlight-color";

/** The color that was used last on this computer. */
export function lastColor(): PdfColor {
  try {
    return pdfColor(localStorage.getItem(KEY));
  } catch {
    return "yellow";
  }
}

export function rememberColor(color: PdfColor) {
  try {
    localStorage.setItem(KEY, color);
  } catch {
    // Without storage the next highlight is yellow again.
  }
}

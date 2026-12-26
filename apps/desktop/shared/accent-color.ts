/** Keeps a chosen accent color readable in every theme. */

type Rgb = [number, number, number];

export function normalizeAccent(value: unknown): string {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value)
    ? value.toLowerCase()
    : "";
}

const read = (hex: string): Rgb =>
  [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16)) as Rgb;
const write = (color: Rgb) =>
  `#${color.map((part) => Math.round(part).toString(16).padStart(2, "0")).join("")}`;

function luminance(color: Rgb) {
  const [r, g, b] = color.map((part) => {
    const value = part / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(read(a)), luminance(read(b))].sort(
    (x, y) => y - x,
  );
  return (light + 0.05) / (dark + 0.05);
}

const mix = (from: Rgb, to: Rgb, share: number) =>
  from.map((part, index) => part + (to[index] - part) * share) as Rgb;

/** A color between two others. 0 is the first one. */
export const mixColors = (from: string, to: string, share: number) =>
  write(mix(read(from), read(to), share));

/** The nearest shade that reads well as text on a background. */
export function readableAccent(accent: string, background: string): string {
  const color = read(accent);
  const goal: Rgb =
    luminance(read(background)) > 0.18 ? [0, 0, 0] : [255, 255, 255];
  for (let share = 0; share <= 1; share += 0.04) {
    const shade = write(mix(color, goal, share));
    if (contrast(shade, background) >= 4.5) return shade;
  }
  return write(goal);
}

/** The variables of a theme that follow the accent. */
export function accentVariables(
  accent: string,
  background: string,
): Record<string, string> {
  const main = readableAccent(accent, background);
  const back = read(background);
  const dark = luminance(back) <= 0.18;
  const tint = (share: number) => write(mix(back, read(main), share));
  const selected = tint(dark ? 0.28 : 0.2);
  return {
    "--accent": main,
    "--accent-hover": write(
      mix(read(main), dark ? [255, 255, 255] : [0, 0, 0], 0.18),
    ),
    "--accent-muted": tint(dark ? 0.26 : 0.18),
    "--selected-bg": selected,
    "--nav-selected-bg": selected,
    "--nav-selected-fg": readableAccent(main, selected),
    "--selection": `${main}40`,
    "--syntax-link": main,
  };
}

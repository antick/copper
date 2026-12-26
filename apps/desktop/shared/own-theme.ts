/** Themes that people make from four colors. Copper works out the rest. */
import { accentVariables, contrast, mixColors } from "./accent-color";

export interface OwnTheme {
  id: string;
  name: string;
  mode: "light" | "dark";
  background: string;
  sidebar: string;
  text: string;
  accent: string;
}

const COLORS = ["background", "sidebar", "text", "accent"] as const;
const MOST = 30;
const isColor = (value: unknown): value is string =>
  typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);

export function readOwnThemes(json: string): OwnTheme[] {
  let value: unknown;
  try {
    value = JSON.parse(json || "[]");
  } catch {
    return [];
  }
  const ids = new Set<string>();
  return (Array.isArray(value) ? value : [])
    .filter((item): item is OwnTheme => {
      const theme = (item ?? {}) as Partial<OwnTheme>;
      if (
        typeof theme.id !== "string" ||
        !/^[\w-]{1,60}$/.test(theme.id) ||
        ids.has(theme.id) ||
        typeof theme.name !== "string" ||
        (theme.mode !== "light" && theme.mode !== "dark") ||
        !COLORS.every((color) => isColor(theme[color]))
      )
        return false;
      ids.add(theme.id);
      return true;
    })
    .slice(0, MOST);
}

/** Text needs this much contrast to be easy to read. */
export const readsWell = ({ text, background, sidebar }: OwnTheme) =>
  contrast(text, background) >= 4.5 && contrast(text, sidebar) >= 4.5;

/** Moves a color toward the text until it can be read on the background. */
function quieter(text: string, background: string, share: number, least = 4.5) {
  for (let part = share; part > 0; part -= 0.04) {
    const color = mixColors(text, background, part);
    if (contrast(color, background) >= least) return color;
  }
  return text;
}

export function ownThemeVariables(theme: OwnTheme): Record<string, string> {
  const { background, sidebar, text, accent, mode } = theme;
  const toText = (share: number) => mixColors(background, text, share);
  const lifted =
    mode === "dark" ? mixColors(background, text, 0.07) : background;
  return {
    "--app-bg": sidebar,
    "--pane-bg": mixColors(sidebar, background, 0.35),
    "--list-bg": mixColors(sidebar, background, 0.2),
    "--editor-bg": background,
    "--elevated-bg": lifted,
    "--hover-bg": `${text}10`,
    "--active-bg": `${text}1c`,
    "--text-primary": text,
    "--text-secondary": quieter(text, background, 0.32),
    "--text-tertiary": quieter(text, background, 0.42),
    "--text-inverse": background,
    "--border-subtle": toText(0.13),
    "--border-strong": toText(0.26),
    "--syntax-heading": text,
    "--syntax-emphasis": text,
    "--syntax-comment": quieter(text, background, 0.42),
    "--syntax-code": quieter(text, background, 0.2),
    ...accentVariables(accent, background),
  };
}

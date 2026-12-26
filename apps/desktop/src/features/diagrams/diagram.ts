/** Draws Mermaid diagrams for reading mode, the editor and exports. */

type Colors = Record<string, string>;

/** Theme color of Copper for each color of a diagram. */
const COLORS: Colors = {
  background: "--editor-bg",
  primaryColor: "--accent-muted",
  primaryTextColor: "--text-primary",
  primaryBorderColor: "--accent",
  secondaryColor: "--pill-green-bg",
  secondaryTextColor: "--text-primary",
  secondaryBorderColor: "--pill-green-fg",
  tertiaryColor: "--pill-blue-bg",
  tertiaryTextColor: "--text-primary",
  tertiaryBorderColor: "--pill-blue-fg",
  lineColor: "--text-secondary",
  textColor: "--text-primary",
  noteBkgColor: "--pill-orange-bg",
  noteTextColor: "--pill-orange-fg",
  noteBorderColor: "--pill-orange-fg",
  errorBkgColor: "--pill-red-bg",
  errorTextColor: "--pill-red-fg",
};

/** Colors of the theme on screen. Empty where there is no theme. */
export function themeColors(): Colors {
  const style = getComputedStyle(document.documentElement);
  return Object.fromEntries(
    Object.entries(COLORS)
      .map(([name, token]) => [name, style.getPropertyValue(token).trim()])
      .filter(([, color]) => color),
  );
}

/** Calls back when Copper changes to other colors. */
export function onThemeChange(changed: () => void) {
  const observer = new MutationObserver(changed);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-color-theme", "data-accent"],
  });
  return () => observer.disconnect();
}

const drawn = new Map<string, Promise<string>>();
const MAX_DRAWN = 60;
let lastId = 0;

async function draw(source: string, colors: Colors | null) {
  const { render } = await import("mermaid");
  const { svg } = await render(
    `diagram-${++lastId}`,
    source,
    colors
      ? { config: { theme: "base", themeVariables: colors } }
      : { config: {} },
  );
  // As a picture the drawing can't run scripts, load files or take the focus.
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/**
 * The address of a drawing. Without colors it has the plain look of a file
 * that is shared. Fails with a message for the reader when it can't be drawn.
 */
export function drawDiagram(
  source: string,
  colors: Colors | null = null,
): Promise<string> {
  const key = JSON.stringify([source, colors]);
  let image = drawn.get(key);
  if (image) drawn.delete(key);
  else
    image = draw(source, colors).catch((cause) => {
      drawn.delete(key);
      throw new Error(diagramProblem(cause));
    });
  drawn.set(key, image);
  for (const old of drawn.keys()) {
    if (drawn.size <= MAX_DRAWN) break;
    drawn.delete(old);
  }
  return image;
}

/** One sentence about what is wrong, with its line when that is known. */
export function diagramProblem(cause: unknown): string {
  const error = cause as {
    code?: string;
    line?: number;
    shortMessage?: string;
    message?: string;
  } | null;
  if (error?.code === "UNSUPPORTED_DIAGRAM")
    return "The first line doesn’t name a kind of diagram, such as “flowchart LR”.";
  const reason = (error?.shortMessage ?? error?.message ?? String(cause))
    .split("\n")[0]
    .replace(/^Error at line \d+, column \d+:\s*/i, "")
    .trim();
  const sentence = /[.!?]$/.test(reason) ? reason : `${reason}.`;
  return error?.line ? `Line ${error.line}: ${sentence}` : sentence;
}

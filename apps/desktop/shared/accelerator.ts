/** A key combination in Electron's notation, such as `Control+Alt+J`. */
const MODIFIERS = ["Command", "Control", "Super", "Alt", "Shift"] as const;
type Modifier = (typeof MODIFIERS)[number];
const KEY =
  /^(?:[A-Z0-9]|F(?:[1-9]|1\d|2[0-4])|Space|Up|Down|Left|Right|Home|End|PageUp|PageDown|Insert)$/;
const FUNCTION_KEY = /^F\d/;

const isModifier = (part: string): part is Modifier =>
  (MODIFIERS as readonly string[]).includes(part);

/** The combination in a fixed order, or "" when it can't be a global one. */
export function normalizeAccelerator(value: unknown): string {
  if (typeof value !== "string") return "";
  const parts = value.split("+");
  const key = parts.pop() ?? "";
  if (!KEY.test(key) || !parts.every(isModifier)) return "";
  if (new Set(parts).size !== parts.length) return "";
  // Shift alone would take a letter away from every app.
  if (!FUNCTION_KEY.test(key) && !parts.some((part) => part !== "Shift"))
    return "";
  return [...MODIFIERS.filter((name) => parts.includes(name)), key].join("+");
}

const NAMED: Record<string, string> = {
  " ": "Space",
  ArrowUp: "Up",
  ArrowDown: "Down",
  ArrowLeft: "Left",
  ArrowRight: "Right",
};

/** The combination of a key press, or "" while only modifiers are down. */
export function acceleratorFromEvent(
  event: Pick<
    KeyboardEvent,
    "key" | "code" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey"
  >,
  mac: boolean,
): string {
  // Alt and Shift change what a key types, so fall back to its place.
  const key = /^[a-z0-9]$/i.test(event.key)
    ? event.key.toUpperCase()
    : (/^(?:Key|Digit)([A-Z0-9])$/.exec(event.code)?.[1] ??
      NAMED[event.key] ??
      (event.code === "Space" ? "Space" : event.key));
  return normalizeAccelerator(
    [
      event.metaKey && (mac ? "Command" : "Super"),
      event.ctrlKey && "Control",
      event.altKey && "Alt",
      event.shiftKey && "Shift",
      key,
    ]
      .filter(Boolean)
      .join("+"),
  );
}

const MAC_NAMES: Record<string, string> = {
  Command: "⌘",
  Control: "⌃",
  Alt: "⌥",
  Shift: "⇧",
};

export function acceleratorLabel(accelerator: string, mac: boolean): string {
  const parts = accelerator.split("+");
  return mac
    ? parts.map((part) => MAC_NAMES[part] ?? part).join("")
    : parts.map((part) => (part === "Control" ? "Ctrl" : part)).join("+");
}

/**
 * Key combinations inside the window, written as `Mod-Alt-Shift-k`. `Mod` is
 * Command on macOS and Ctrl elsewhere.
 */

const PLACES: Record<string, string> = {
  Backslash: "\\",
  BracketLeft: "[",
  BracketRight: "]",
  Comma: ",",
  Equal: "=",
  Minus: "-",
  Period: ".",
  Quote: "'",
  Semicolon: ";",
  Slash: "/",
  Backquote: "`",
};
/** Signs that Shift makes from other keys on common keyboards. */
const UNSHIFTED: Record<string, string> = {
  "|": "\\",
  "{": "[",
  "}": "]",
  "<": ",",
  "+": "=",
  _: "-",
  ">": ".",
  '"': "'",
  ":": ";",
  "?": "/",
  "~": "`",
};
/** Digits with Shift, for a key press that does not say which key it was. */
const SHIFTED_DIGITS: Record<string, string> = { "&": "7", "*": "8", "(": "9" };
const SIGNS = new Set(Object.values(PLACES));

type Press = Pick<
  KeyboardEvent,
  "key" | "code" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey"
>;

/**
 * The combination of a key press, or "" while only modifiers are down. The sign
 * that a key types counts, because it is in another place on other keyboards.
 */
export function keyOfEvent(event: Press): string {
  if (
    /^(?:Control|Meta|Alt|Shift|Dead|Process|Unidentified|AltGraph|OS|CapsLock)$/.test(
      event.key,
    )
  )
    return "";
  let key = event.key;
  let { shiftKey } = event;
  if (/^[a-z]$/i.test(key)) key = key.toLowerCase();
  // This key has a sign of its own in each country, and one shortcut.
  else if (event.code === "Backslash") key = PLACES.Backslash;
  else if (SIGNS.has(key)) {
    // Some keyboards need Shift for a plain sign, such as / above the 7.
    shiftKey = false;
  } else if (/^Digit\d$/.test(event.code ?? "")) key = event.code.slice(5);
  else if (event.altKey && /^Key[A-Z]$/.test(event.code ?? ""))
    // Alt types special letters on macOS, so the place of the key counts.
    key = event.code.slice(3).toLowerCase();
  else if (event.altKey && PLACES[event.code]) key = PLACES[event.code];
  else if (shiftKey && UNSHIFTED[key]) key = UNSHIFTED[key];
  else if (shiftKey && !event.code && SHIFTED_DIGITS[key])
    key = SHIFTED_DIGITS[key];
  else if (key === " ") key = "Space";
  return [
    (event.ctrlKey || event.metaKey) && "Mod",
    event.altKey && "Alt",
    shiftKey && "Shift",
    key.length === 1 ? key.toLowerCase() : key,
  ]
    .filter(Boolean)
    .join("-");
}

/** Whether a combination can be a shortcut without taking a letter away. */
export function canBeShortcut(key: string): boolean {
  return /(?:^|-)(?:Mod|Alt)-/.test(key) || /^(?:Shift-)?F\d+$/.test(key);
}

const NAMES: Record<string, string> = {
  ArrowUp: "↑",
  ArrowDown: "↓",
  ArrowLeft: "←",
  ArrowRight: "→",
  PageUp: "Page Up",
  PageDown: "Page Down",
};

/** A combination the way the platform writes it. */
export function keyLabel(key: string, mac: boolean): string {
  if (!key) return "";
  // The key itself can be a hyphen.
  const last = key.endsWith("-") ? "-" : (key.split("-").at(-1) ?? "");
  const parts = key.slice(0, key.length - last.length).split("-");
  const name = NAMES[last] ?? (last.length === 1 ? last.toUpperCase() : last);
  const has = (part: string) => parts.includes(part);
  return mac
    ? `${has("Ctrl") ? "⌃" : ""}${has("Alt") ? "⌥" : ""}${has("Shift") ? "⇧" : ""}${has("Mod") ? "⌘" : ""}${name}`
    : [
        (has("Mod") || has("Ctrl")) && "Ctrl",
        has("Alt") && "Alt",
        has("Shift") && "Shift",
        name,
      ]
        .filter(Boolean)
        .join("+");
}

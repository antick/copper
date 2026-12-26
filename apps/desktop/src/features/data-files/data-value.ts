import { parse as parseYaml } from "yaml";
import { fileExtension } from "../../../shared/file-kinds";

/** Reads JSON, JSON with comments and YAML. Throws with a reason. */
export function readData(path: string, text: string): unknown {
  const kind = fileExtension(path);
  if (kind === "yaml" || kind === "yml")
    return parseYaml(text, { maxAliasCount: 100 });
  if (!text.trim()) return null;
  return JSON.parse(kind === "jsonc" ? withoutComments(text) : text);
}

/** Blanks comments and commas before a closing bracket, outside strings. */
export function withoutComments(text: string): string {
  return text
    .replace(/"(?:\\.|[^"\\])*"|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (part) =>
      part.startsWith('"') ? part : " ",
    )
    .replace(/"(?:\\.|[^"\\])*"|,(?=\s*[\]}])/g, (part) =>
      part.startsWith('"') ? part : "",
    );
}

export interface DataEntry {
  key: string;
  /** Address of the value, such as `items[2].name`. */
  place: string;
  value: unknown;
}

export const isBranch = (value: unknown): value is object =>
  typeof value === "object" && value !== null && !(value instanceof Date);

export function entriesOf(value: object, place: string): DataEntry[] {
  if (Array.isArray(value))
    return value.map((item, index) => ({
      key: String(index),
      place: `${place}[${index}]`,
      value: item,
    }));
  return Object.entries(value).map(([key, item]) => ({
    key,
    place: /^[\p{L}_$][\p{L}\p{N}_$]*$/u.test(key)
      ? place
        ? `${place}.${key}`
        : key
      : `${place}[${JSON.stringify(key)}]`,
    value: item,
  }));
}

export function shortValue(value: unknown): string {
  if (Array.isArray(value))
    return `${value.length} ${value.length === 1 ? "item" : "items"}`;
  if (isBranch(value)) {
    const count = Object.keys(value).length;
    return `${count} ${count === 1 ? "key" : "keys"}`;
  }
  return typeof value === "string" ? value : String(value);
}

/** Addresses of values whose key or text matches, and of all above them. */
export function matchingPlaces(root: unknown, query: string): Set<string> {
  const wanted = query.trim().toLocaleLowerCase();
  const found = new Set<string>();
  const walk = (value: unknown, place: string): boolean => {
    if (!isBranch(value))
      return shortValue(value).toLocaleLowerCase().includes(wanted);
    let any = false;
    for (const entry of entriesOf(value, place)) {
      const inside = walk(entry.value, entry.place);
      if (inside || entry.key.toLocaleLowerCase().includes(wanted)) {
        found.add(entry.place);
        any = true;
      }
    }
    return any;
  };
  walk(root, "");
  return found;
}

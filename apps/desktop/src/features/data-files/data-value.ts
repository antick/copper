import { parseDocument, visit } from "yaml";
import { fileExtension } from "../../../shared/file-kinds";

/** A number as the file has it, because a number in the page is not exact. */
interface WrittenNumber {
  rawJSON: string;
}
const { rawJSON, isRawJSON } = JSON as unknown as {
  rawJSON?: (text: string) => WrittenNumber;
  isRawJSON?: (value: unknown) => value is WrittenNumber;
};
const isWritten = (value: unknown): value is WrittenNumber =>
  isRawJSON?.(value) ?? false;

const DECIMAL = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i;
/** The digits that make up the amount, without zeros at either end. */
const digitsOf = (text: string) =>
  text
    .replace(/e.*$/i, "")
    .replace(/\D/g, "")
    .replace(/^0+|0+$/g, "");

/** The number, or its text when the number would show other digits. */
function exact(value: number, source: string | undefined) {
  if (
    !source ||
    !DECIMAL.test(source) ||
    digitsOf(source) === digitsOf(String(value))
  )
    return value;
  try {
    return rawJSON?.(source.replace(/^\+/, "")) ?? value;
  } catch {
    // YAML has ways to write a number that JSON has not.
    return source;
  }
}

function readYaml(text: string): unknown {
  const file = parseDocument(text);
  const [problem] = file.errors;
  if (problem) throw problem;
  visit(file, {
    Scalar(place, node) {
      if (typeof node.value !== "number") return;
      const value = exact(node.value, node.source);
      if (value !== node.value)
        // A key is text in any case.
        node.value = place === "key" ? node.source : value;
    },
  });
  return file.toJS({ maxAliasCount: 100 });
}

/** Reads JSON, JSON with comments and YAML. Throws with a reason. */
export function readData(path: string, text: string): unknown {
  const kind = fileExtension(path);
  if (kind === "yaml" || kind === "yml") return readYaml(text);
  if (!text.trim()) return null;
  return JSON.parse(
    kind === "jsonc" ? withoutComments(text) : text,
    // Only long numbers need a second look, and large files are slow with it.
    /[\d.]{16}/.test(text)
      ? (_key, value: unknown, written?: { source?: string }) =>
          typeof value === "number" ? exact(value, written?.source) : value
      : undefined,
  );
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
  typeof value === "object" &&
  value !== null &&
  !(value instanceof Date) &&
  !isWritten(value);

/** What the styles call the kind of a value. */
export const kindOfValue = (value: unknown) =>
  value === null
    ? "null"
    : isWritten(value)
      ? "number"
      : isBranch(value)
        ? "branch"
        : typeof value;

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
  if (isWritten(value)) return value.rawJSON;
  if (Array.isArray(value))
    return `${value.length} ${value.length === 1 ? "item" : "items"}`;
  if (isBranch(value)) {
    const count = Object.keys(value).length;
    return `${count} ${count === 1 ? "key" : "keys"}`;
  }
  return typeof value === "string" ? value : String(value);
}

/** Whether a search finds a text of the file. */
export const isFound = (text: string, query: string) =>
  text.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());

/** Addresses of values whose key or text matches, and of all above them. */
export function matchingPlaces(root: unknown, query: string): Set<string> {
  const found = new Set<string>();
  const walk = (value: unknown, place: string): boolean => {
    if (!isBranch(value)) return isFound(shortValue(value), query);
    let any = false;
    for (const entry of entriesOf(value, place)) {
      const inside = walk(entry.value, entry.place);
      if (inside || isFound(entry.key, query)) {
        found.add(entry.place);
        any = true;
      }
    }
    return any;
  };
  walk(root, "");
  return found;
}

import { useState } from "react";
import { parseDocument } from "yaml";

const OPEN_KEY = "reading-properties";
const BLOCK = /^---\r?\n([\s\S]*?)\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/;

/** Properties at the top of a file, or none when they can't be read. */
export function fileProperties(source: string): [string, string[]][] {
  const block = BLOCK.exec(source)?.[1];
  if (!block) return [];
  let values: unknown;
  try {
    const parsed = parseDocument(block);
    if (parsed.errors.length) return [];
    values = parsed.toJS({ maxAliasCount: 20 });
  } catch {
    return [];
  }
  if (!values || typeof values !== "object" || Array.isArray(values)) return [];
  const text = (value: unknown) =>
    value !== null && typeof value === "object"
      ? JSON.stringify(value)
      : String(value ?? "");
  return Object.entries(values).map(([name, value]) => [
    name,
    (Array.isArray(value) ? value : [value]).map(text),
  ]);
}

/** Properties of a file that is open outside a Vault. */
export function FileProperties({ source }: { source: string }) {
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem(OPEN_KEY) !== "false";
    } catch {
      return true;
    }
  });
  const properties = fileProperties(source);
  if (!properties.length) return null;
  return (
    <details
      className="reader-properties"
      open={open}
      onToggle={(event) => {
        const next = event.currentTarget.open;
        setOpen(next);
        try {
          localStorage.setItem(OPEN_KEY, String(next));
        } catch {
          // The choice only lasts for this file.
        }
      }}
    >
      <summary>Properties</summary>
      <dl>
        {properties.map(([name, values]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>
              {values.length > 1
                ? [...new Set(values)].map((value) => (
                    <span key={value}>{value}</span>
                  ))
                : values[0] || "Empty"}
            </dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

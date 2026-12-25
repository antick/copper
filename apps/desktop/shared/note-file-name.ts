/** Names for notes that are created from text. */

const UNSAFE_NAME = /[\\/:*?"<>|#^[\]]/g;

function withoutControlCharacters(value: string) {
  return [...value].map((ch) => (ch.charCodeAt(0) < 32 ? " " : ch)).join("");
}

/** A file name for a note called after a line of text, not used in `existing`. */
export function noteFileName(
  title: string,
  existing: ReadonlySet<string>,
  fallback = "Note",
) {
  const cleaned =
    withoutControlCharacters(title)
      .replace(UNSAFE_NAME, " ")
      .replace(/\s+/g, " ")
      .replace(/^[.\s]+|[.\s]+$/g, "")
      .trim() || fallback;
  const base = Array.from(cleaned).slice(0, 80).join("").trimEnd();
  const taken = new Set([...existing].map((path) => path.toLowerCase()));
  // Native atomicWrite uses .<filename>.<36-character UUID>.copper-tmp.
  // Keep that component within 255 UTF-8 bytes, including any numeric suffix.
  const tempOverhead = 2 + 36 + ".copper-tmp".length;
  const budget = 255 - tempOverhead;
  const encoder = new TextEncoder();
  const buffer = new Uint8Array(budget);
  for (let number = 1; ; number++) {
    const suffix = number === 1 ? ".md" : ` ${number}.md`;
    // encodeInto stops before a partial code point and reports UTF-16 units.
    const { read } = encoder.encodeInto(
      base,
      buffer.subarray(0, budget - suffix.length),
    );
    const stem = base.slice(0, read).replace(/[.\s]+$/g, "") || fallback;
    const candidate = stem + suffix;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
}

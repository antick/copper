import { groupColors } from "../../../shared/tab-group";

/** The same color for the same calendar, without a setting. */
export function colorForText(text: string) {
  let hash = 0;
  for (const char of text)
    hash = (hash * 31 + (char.codePointAt(0) ?? 0)) >>> 0;
  return groupColors[hash % groupColors.length] ?? "blue";
}

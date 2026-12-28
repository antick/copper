import { READING_PROPERTY } from "./reading-list";

/** Names that Copper reads itself. Renaming them would break its features. */
const RESERVED = new Set([
  "title",
  "tags",
  "aliases",
  "type",
  "source",
  "added",
  "clipped",
  READING_PROPERTY,
  "dropCap",
  "__proto__",
  "constructor",
  "prototype",
]);

/** Why a property can't have or lose a name, or undefined when it can. */
export function propertyNameProblem(name: string): string | undefined {
  if (!name.trim()) return "Enter a name.";
  if (name !== name.trim() || /[\r\n:#]/.test(name) || name.length > 100)
    return "A name can’t have line breaks, colons, # or spaces at its ends.";
  if (RESERVED.has(name)) return `Copper uses “${name}” itself.`;
  return undefined;
}

export interface PropertyRename {
  changed: string[];
  /** Notes that already have the new name. */
  taken: string[];
  failed: string[];
  /** Locked notes, which keep the old name. */
  locked: string[];
  undo?: string;
}

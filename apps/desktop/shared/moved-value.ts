export type PropertyScalar = string | number | boolean;

/** Keeps a number or checkbox what it was when the new value allows it. */
function alike(old: unknown, value: PropertyScalar): PropertyScalar {
  if (typeof value !== "string") return value;
  if (typeof old === "boolean" && /^(?:true|false)$/.test(value))
    return value === "true";
  if (typeof old === "number" && value.trim() && Number.isFinite(Number(value)))
    return Number(value);
  return value;
}

/**
 * A property after its note moved to another board column. A list is in the
 * column of its first value, so only that value changes. An empty value is the
 * column of notes without one, and undefined removes the property.
 */
export function movedValue(current: unknown, value: PropertyScalar): unknown {
  if (Array.isArray(current)) {
    if (value === "") return [];
    const at = current.findIndex(
      (item) => item !== null && typeof item !== "object" && String(item),
    );
    const next = alike(current[at], value);
    if (at < 0) return [next, ...current];
    return current.flatMap((item, index) =>
      index === at ? [next] : String(item) === String(next) ? [] : [item],
    );
  }
  if (value === "" && typeof current !== "string") return undefined;
  return alike(current, value);
}

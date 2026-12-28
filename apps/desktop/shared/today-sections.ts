/** Which sections Today shows, and in which order. Kept with the Vault’s session. */
export interface TodayLayout {
  /** Ids of sections. It can hold ones that this Copper does not know. */
  order: string[];
  hidden: string[];
}

const ids = (value: unknown) =>
  Array.isArray(value)
    ? [
        ...new Set(
          value.filter(
            (id): id is string => typeof id === "string" && id !== "",
          ),
        ),
      ].slice(0, 100)
    : [];

export function normalizeTodayLayout(value: unknown): TodayLayout {
  const given = (value ?? {}) as Partial<Record<keyof TodayLayout, unknown>>;
  return { order: ids(given.order), hidden: ids(given.hidden) };
}

/**
 * All sections in the user's order. A section that is new since the order was
 * saved comes after the one it follows by default.
 */
export function sectionOrder(
  { order }: Pick<TodayLayout, "order">,
  known: readonly string[],
): string[] {
  const all = [...order];
  known.forEach((id, at) => {
    if (all.includes(id)) return;
    const before = known
      .slice(0, at)
      .filter((one) => all.includes(one))
      .at(-1);
    all.splice(before === undefined ? 0 : all.indexOf(before) + 1, 0, id);
  });
  return all;
}

/** Saves a new order of the known sections. Unknown ones keep their place. */
export function reorderSections(
  layout: TodayLayout,
  known: readonly string[],
  next: readonly string[],
): TodayLayout {
  const left = [...next];
  return {
    ...layout,
    order: sectionOrder(layout, known).map((id) =>
      next.includes(id) ? (left.shift() ?? id) : id,
    ),
  };
}

export function showSection(
  layout: TodayLayout,
  id: string,
  shown: boolean,
): TodayLayout {
  const others = layout.hidden.filter((one) => one !== id);
  return { ...layout, hidden: shown ? others : [...others, id] };
}
